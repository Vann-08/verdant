import { useState } from 'react'
import { ArrowUpRight, Plus, TriangleAlert } from 'lucide-react'
import type { GrowingCycle, PageKey } from '../../domain/types'
import { useApp } from '../../store/AppStore'
import { climateClash, climateVars } from '../../store/useFacility'
import { PlantArt } from '../../components/viz/PlantArt'
import { Confirm } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { cycleProgress, fmtDate } from '../../lib/horticulture'
import { rackOfZone } from '../../lib/layout'
import { numLocale, useT } from '../../i18n'

/** "A1, A2, A3, A4, B2" → "Rack A, B2" so a whole rack reads as one. */
function placeText(c: GrowingCycle, tiersOf: (rack: string) => number, t: ReturnType<typeof useT>['t']) {
  const byRack = new Map<string, string[]>()
  for (const z of c.zoneIds) byRack.set(rackOfZone(z), [...(byRack.get(rackOfZone(z)) ?? []), z])
  return [...byRack].map(([rack, ids]) => (ids.length === tiersOf(rack) ? t('Rack {rack}', { rack }) : ids.join(', '))).join(', ')
}

/**
 * Every crop growing now, each with its own planting date and progress. One
 * crop leads: the room's climate, lighting and irrigation follow its preset.
 */
export function CropsOnRacks({ go, onZone }: { go: (p: PageKey) => void; onZone: (zoneId: string) => void }) {
  const { state, presetOf, preset: leadPreset, endCycle, setLead } = useApp()
  const { t } = useT()
  const toast = useToast()
  const [ask, setAsk] = useState<{ kind: 'end' | 'lead'; c: GrowingCycle } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>, ok: string, vars: Record<string, string>) => {
    setBusy(true)
    try { await f(); setAsk(null); toast({ tone: ok.startsWith('Room') ? 'success' : 'info', title: t(ok, vars) }) }
    catch (e) { toast({ tone: 'error', title: t('Could not save the change'), body: t((e as Error).message) }) }
    finally { setBusy(false) }
  }
  const tiersOf = (rack: string) => state.layout.find((r) => r.id === rack)?.tiers ?? 0
  const list = [...state.cycles].sort((a, b) => (a.id === state.leadId ? -1 : b.id === state.leadId ? 1 : a.plantingDate.localeCompare(b.plantingDate)))

  return (
    <section aria-labelledby="crops-h">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="crops-h" className="display text-[22px] font-[440]">{t('Crops on the racks')}</h2>
          <p className="text-[12.5px] text-ink-3">{t('Each crop keeps its own planting date and progress. The leading crop sets the room climate, lighting and irrigation.')}</p>
        </div>
        <button className="btn btn-ghost h-9" onClick={() => go('library')}><Plus className="size-4" /> {t('Plant another crop')}</button>
      </div>
      {list.length === 0 && (
        <p className="border-y border-line py-6 text-[13px] text-ink-2">{t('Nothing is planted on the racks. Pick a crop in the plant library and choose its racks or tiers.')}</p>
      )}
      <ul className="divide-y divide-line border-y border-line empty:hidden">
        {list.map((c) => {
          const p = presetOf(c)
          const pr = cycleProgress(c, p)
          const lead = c.id === state.leadId
          const clash = lead ? null : climateClash(p, state.targets)
          return (
            <li key={c.id} className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[56px_minmax(0,3fr)_minmax(0,3fr)_auto]">
              <div className="grid size-14 place-items-center rounded-[3px] bg-forest"><PlantArt id={p.art} tone={p.tone} growth={0.45 + (pr.pct / 100) * 0.55} className="size-12" /></div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="display text-[19px] leading-tight">{t(p.commonName)}</span>
                  {lead && <span className="rounded-[2px] bg-lime px-1.5 py-0.5 text-[10.5px] font-semibold text-forest">{t('Leads room climate')}</span>}
                </p>
                <button className="mt-0.5 text-left text-[12.5px] text-ink-2 hover:text-botanical hover:underline" onClick={() => onZone(c.zoneIds[0])}>
                  {placeText(c, tiersOf, t)} · {t('{n} plants', { n: c.plantCount.toLocaleString(numLocale()) })}
                </button>
                {clash && <p className="mt-1 flex items-start gap-1.5 text-[12px] text-warn"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{t(clash, { ...climateVars(p), lead: t(leadPreset.commonName) })}</p>}
              </div>
              <div className="col-span-2 min-w-0 md:col-span-1">
                <div className="flex justify-between gap-2 text-[12px]">
                  <span className="text-ink-2">{t('{p}, day {a} of {b}', { p: t(pr.phase.label), a: pr.dap, b: pr.totalDays })}</span>
                  <span className="num text-ink-3">{t('Planted {date}', { date: fmtDate(c.plantingDate, { day: 'numeric', month: 'short' }) })}</span>
                </div>
                <div className="mt-1.5 h-1.5 bg-line"><div className="h-full bg-botanical transition-[width] duration-700" style={{ width: `${pr.pct}%` }} /></div>
                <p className="mt-1 text-[11.5px] text-ink-3">{pr.daysToHarvest ? t('Harvest from {date}, in {n} days', { date: fmtDate(pr.harvestStart, { day: 'numeric', month: 'short' }), n: pr.daysToHarvest }) : t('Harvest window open')}</p>
              </div>
              <div className="col-span-2 flex flex-wrap justify-end gap-1.5 md:col-span-1">
                {!lead && <button className="btn btn-ghost h-8 px-3 text-[12.5px]" onClick={() => setAsk({ kind: 'lead', c })}>{t('Make leading crop')}</button>}
                <button className="btn btn-ghost h-8 px-3 text-[12.5px]" onClick={() => setAsk({ kind: 'end', c })}>{t('End cycle')}</button>
              </div>
            </li>
          )
        })}
      </ul>
      <button className="mt-2 flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline" onClick={() => go('growth')}>{t('Growth log for each crop')} <ArrowUpRight className="size-3.5" /></button>

      {ask?.kind === 'lead' && (
        <Confirm title={t('Make {name} the leading crop?', { name: t(presetOf(ask.c).commonName) })} confirmLabel={t('Switch room climate')}
          body={t('Climate targets, the lighting schedule and irrigation switch from the {from} preset to the {to} preset. Manual changes to them are replaced.', { from: t(leadPreset.commonName), to: t(presetOf(ask.c).commonName) })}
          busy={busy} onCancel={() => !busy && setAsk(null)}
          onConfirm={() => run(() => setLead(ask.c.id), 'Room climate now follows {name}', { name: t(presetOf(ask.c).commonName) })} />
      )}
      {ask?.kind === 'end' && (
        <Confirm tone="danger" title={t('End the {name} cycle?', { name: t(presetOf(ask.c).commonName).toLowerCase() })} confirmLabel={t('End cycle')}
          body={t('{zones} become free, and this crop\'s growth log on the dashboard is removed.', { zones: ask.c.zoneIds.join(', ') })
            + (ask.c.id === state.leadId ? ' ' + t('The room climate will follow the next crop in the list.') : '')}
          busy={busy} onCancel={() => !busy && setAsk(null)}
          onConfirm={() => run(() => endCycle(ask.c.id), '{name} cycle ended', { name: t(presetOf(ask.c).commonName) })} />
      )}
    </section>
  )
}
