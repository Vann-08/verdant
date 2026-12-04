import { useState, type FormEvent } from 'react'
import { MapPin } from 'lucide-react'
import { useSession } from '../../app/SessionProvider'
import { useGrower } from '../../store/GrowerStore'
import { useToast } from '../../components/ui/Toast'
import { useT } from '../../i18n'
import { Field } from './shared'

/**
 * Shown where a cycle would start but there is no zone to start it in. People
 * who may manage the layout create one here; everyone else is told who can.
 */
export function NoZone() {
  const { identity, workspace, can, holds } = useSession()
  const { data, reload } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const [name, setName] = useState(t('Main'))
  const [busy, setBusy] = useState(false)
  const org = identity!.org
  const mayCreate = org.editable && can('facility.manage')
  const isOrg = workspace?.kind === 'organization'

  if (data.places.length > 0 || !mayCreate) {
    const text = data.places.length > 0
      ? 'Your role cannot start cycles in the zones you can see. Ask a manager for a role in one of them.'
      : holds('facility.manage') ? 'There are no growing zones yet. Add one under Facility Management.'
        : 'There are no growing zones you can use yet. Ask a manager to add one under Facility Management, or to give you a role in one.'
    return <p className="rounded-md border border-line bg-paper p-5 text-[13.5px] text-ink-2">{t(text)}</p>
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !workspace) return
    setBusy(true)
    try {
      const ws = workspace.id
      let s = await org.structure(ws)
      if (s.facilities.length === 0) { await org.addFacility(ws, isOrg ? 'Facility 1' : 'Home'); s = await org.structure(ws) }
      let room = s.rooms[0]
      if (!room) { await org.addRoom(ws, s.facilities[0].id, isOrg ? 'Room 1' : 'Indoor'); s = await org.structure(ws); room = s.rooms[0] }
      await org.addZone(ws, room.facilityId, room.id, name.trim(), null)
      toast({ tone: 'success', title: t('Zone added'), body: t('You can start a cycle in it now.') })
      reload()
    } catch (err) {
      toast({ tone: 'error', title: t('Could not save'), body: t((err as Error).message) })
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="rounded-md border border-line bg-paper p-5" aria-labelledby="first-zone-h">
      <h2 id="first-zone-h" className="display flex items-center gap-2 text-[19px]"><MapPin className="size-4 text-botanical" />{t('Add a place to grow first')}</h2>
      <p className="mt-1 max-w-xl text-[13px] text-ink-2">{t(isOrg
        ? 'This organization has no growing zones yet. Name the first one; a facility and room are created with it, and you can rename or add more under Facility Management.'
        : 'Your garden has no growing zone yet. Name one, for example the shelf or rack where your plants grow.')}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label={t('Zone name')} className="w-64 max-w-full"><input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        <button className="btn btn-primary" disabled={busy || !name.trim()}>{t('Add zone')}</button>
      </div>
    </form>
  )
}
