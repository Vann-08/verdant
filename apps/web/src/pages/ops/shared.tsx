import { useCallback, useEffect, useState } from 'react'
import type { Structure } from '../../domain/org'
import type { GardenCycle, GrowerData } from '../../domain/grower'
import type { PlantPreset } from '../../domain/types'
import { useSession } from '../../app/SessionProvider'
import { cycleProgress } from '../../lib/horticulture'
import { useT } from '../../i18n'

/** Loads the workspace's facilities, rooms and zones. */
export function useStructure() {
  const { identity, workspace } = useSession()
  const [structure, setStructure] = useState<Structure | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!identity || !workspace) return
    let live = true
    identity.org.structure(workspace.id)
      .then((s) => { if (live) { setStructure(s); setError(null) } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [identity, workspace, tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { structure, error, reload }
}

/** Who did something. Local mode has one person, so records carry no actor there. */
export function useWho() {
  const { identity, user } = useSession()
  const { t } = useT()
  return (names: GrowerData['names'], id?: string | null) => {
    if (identity?.mode === 'local' || !id) return t('You')
    if (id === user?.id) return t('You')
    return names[id] || t('Former member')
  }
}

export const DAY_MS = 86_400_000
export const isoDaysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10)

/** Expected yield for a cycle and when it lands. */
export function expected(c: GardenCycle, p: PlantPreset) {
  const prog = cycleProgress(c, p)
  return { grams: c.plantCount * p.yieldPerPlantG, start: prog.harvestStart, end: prog.harvestEnd, prog }
}

/** Light area for a cycle: v1 trays hold 72 plants on 2.4 m². */
export const AREA_PER_PLANT_M2 = 2.4 / 72
