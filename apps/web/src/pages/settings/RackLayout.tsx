import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { RackDef } from '../../domain/types'
import { useApp } from '../../store/AppStore'
import { useSession } from '../../app/SessionProvider'
import { useToast } from '../../components/ui/Toast'
import { LAYOUT_LIMITS, layoutProblems, nextRackId, plantedZones, rackOfZone, zonesLost } from '../../lib/layout'
import { fmt } from '../../lib/metrics'
import { numLocale, useT } from '../../i18n'
import { PageHeader } from '../../components/ui/primitives'

const num = (v: string) => (v === '' ? NaN : Number(v))

/**
 * How many racks the growing room has, how many tiers each rack has, and the
 * tray on each tier. Tiers with a crop on them cannot be removed until that
 * crop's cycle ends or moves.
 */
export function RackLayout() {
  const { state, saveLayout } = useApp()
  const { identity, holds } = useSession()
  const { t } = useT()
  const toast = useToast()
  const [draft, setDraft] = useState<RackDef[]>(state.layout)
  const [saving, setSaving] = useState(false)
  useEffect(() => setDraft(state.layout), [state.layout])

  const cloud = identity?.mode === 'cloud'
  const canEdit = !cloud || holds('facility.manage')
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.layout)
  const planted = plantedZones(state.cycles)
  const plantedOn = (rack: string) => planted.filter((z) => rackOfZone(z) === rack)
  const highestPlanted = (rack: string) => Math.max(0, ...plantedOn(rack).map((z) => Number(z.slice(rack.length))))
  const lost = zonesLost(state.cycles, draft)
  const problems = [
    ...layoutProblems(draft).map((p) => t(p)),
    ...(lost.length ? [t('{z} have crops on them. End or move those cycles first.', { z: lost.join(', ') })] : []),
  ]
  const totals = {
    racks: draft.length,
    tiers: draft.reduce((n, r) => n + (r.tiers || 0), 0),
    sites: draft.reduce((n, r) => n + (r.tiers || 0) * (r.sites || 0), 0),
  }

  const set = (i: number, patch: Partial<RackDef>) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const add = () => {
    const id = nextRackId(draft)
    if (!id) return
    const last = draft[draft.length - 1] ?? { tiers: 4, sites: 72, areaM2: 2.4 }
    setDraft((d) => [...d, { id, tiers: last.tiers, sites: last.sites, areaM2: last.areaM2 }])
  }
  const save = async () => {
    setSaving(true)
    try {
      await saveLayout(draft.map((r) => ({ ...r, id: r.id.toUpperCase() })))
      toast({ tone: 'success', title: t('Rack layout saved'), body: t(cloud ? 'Everyone in this workspace now sees {n} racks.' : '{n} racks, saved in this browser.', { n: draft.length }) })
    } catch (e) {
      toast({ tone: 'error', title: t('Could not save the rack layout'), body: t((e as Error).message) })
    } finally { setSaving(false) }
  }

  return (
    <div className="space-y-4">
      {!canEdit && <p className="text-[12.5px] text-ink-3">{t('Only people who manage facilities can change the rack layout.')}</p>}
      <div className="scrollbar-none overflow-x-auto">
        <table className="w-full min-w-[560px] text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-ink-3">
              <th className="py-2 pr-3 font-normal">{t('Rack')}</th>
              <th className="py-2 pr-3 font-normal">{t('Tiers')}</th>
              <th className="py-2 pr-3 font-normal">{t('Plant sites per tier')}</th>
              <th className="py-2 pr-3 font-normal">{t('Tier area, m²')}</th>
              <th className="py-2 pr-3 font-normal">{t('Planted now')}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {draft.map((r, i) => {
              const saved = state.layout.find((x) => x.id === r.id)
              const busy = plantedOn(saved ? r.id : '').length > 0
              const minTiers = Math.max(1, highestPlanted(r.id))
              return (
                <tr key={i}>
                  <td className="py-2 pr-3">
                    <input className="field h-9 w-20 uppercase" value={r.id} maxLength={3} disabled={!canEdit || busy} aria-label={t('Rack name')}
                      title={busy ? t('Crops grow on this rack. End or move them before renaming it.') : undefined}
                      onChange={(e) => set(i, { id: e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase() })} />
                  </td>
                  <td className="py-2 pr-3">
                    <input type="number" className="field num h-9 w-20" min={minTiers} max={LAYOUT_LIMITS.tiers} step={1} value={Number.isNaN(r.tiers) ? '' : r.tiers} disabled={!canEdit}
                      aria-label={t('Tiers on rack {rack}', { rack: r.id })} onChange={(e) => set(i, { tiers: num(e.target.value) })} />
                  </td>
                  <td className="py-2 pr-3">
                    <input type="number" className="field num h-9 w-24" min={1} max={LAYOUT_LIMITS.sites} step={1} value={Number.isNaN(r.sites) ? '' : r.sites} disabled={!canEdit}
                      aria-label={t('Plant sites per tier on rack {rack}', { rack: r.id })} onChange={(e) => set(i, { sites: num(e.target.value) })} />
                  </td>
                  <td className="py-2 pr-3">
                    <input type="number" className="field num h-9 w-24" min={0.1} max={100} step={0.1} value={Number.isNaN(r.areaM2) ? '' : r.areaM2} disabled={!canEdit}
                      aria-label={t('Tier area on rack {rack}', { rack: r.id })} onChange={(e) => set(i, { areaM2: num(e.target.value) })} />
                  </td>
                  <td className="py-2 pr-3 text-[12.5px] text-ink-2">{busy ? t('{n} tiers', { n: plantedOn(r.id).length }) : <span className="text-ink-3">{t('Empty')}</span>}</td>
                  <td className="py-2 text-right">
                    <button className="grid size-8 place-items-center rounded-[4px] text-ink-3 hover:bg-[#ebeae0] hover:text-crit disabled:opacity-40" disabled={!canEdit || busy || draft.length <= 1}
                      title={busy ? t('Crops grow on this rack. End or move them first.') : t('Remove rack {rack}', { rack: r.id })} aria-label={t('Remove rack {rack}', { rack: r.id })}
                      onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className="btn btn-ghost h-9" disabled={!canEdit || draft.length >= LAYOUT_LIMITS.racks} onClick={add}><Plus className="size-4" /> {t('Add rack')}</button>
        <p className="num text-[12.5px] text-ink-3">{t('{r} racks, {z} tiers, {s} plant sites', { r: totals.racks, z: totals.tiers, s: totals.sites.toLocaleString(numLocale()) })}{draft.length ? ` · ${fmt(draft.reduce((n, r) => n + (r.tiers || 0) * (r.areaM2 || 0), 0), 1)} m²` : ''}</p>
      </div>

      {dirty && problems.length > 0 && (
        <ul className="space-y-1 rounded-[4px] border border-crit/25 bg-[#fbf3f0] p-3 text-[12.5px] text-crit" role="alert">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      {canEdit && (
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button className="btn btn-ghost" disabled={!dirty || saving} onClick={() => setDraft(state.layout)}>{t('Discard')}</button>
          <button className="btn btn-primary" disabled={!dirty || saving || problems.length > 0} onClick={save}>
            {saving && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}{t(saving ? 'Saving' : 'Save layout')}
          </button>
        </div>
      )}
    </div>
  )
}

/** Grower and manager page: the room's racks and tiers. */
export function RackLayoutPage() {
  const { t } = useT()
  return (
    <div className="space-y-6">
      <PageHeader title={t('Rack layout')} lede={t('How many racks the growing room has and how many tiers each rack holds. Every tier is a zone you can plant on its own.')} />
      <div className="max-w-4xl rounded-md border border-line bg-paper p-5"><RackLayout /></div>
    </div>
  )
}
