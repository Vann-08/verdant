import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { CareRecord, CycleStatus, GardenCycle, GrowerData, HarvestRecord, HealthEntry, NewCycle, NewHarvest, NewHealthEntry, Place } from '../domain/grower'
import type { PlantPreset } from '../domain/types'
import { PRESET_MAP } from '../data/presets'
import { useSession } from '../app/SessionProvider'
import { useApp } from './AppStore'

interface GrowerCtx {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  data: GrowerData
  reload: () => void
  /** The cycle's plant, or null when it is a custom preset this browser does not have. */
  presetOf: (c: GardenCycle) => PlantPreset | null
  placeOf: (c: GardenCycle) => Place | undefined
  /** Every call throws a readable message when the server refuses it. */
  createCycle: (input: NewCycle) => Promise<GardenCycle>
  endCycle: (c: GardenCycle, status: Exclude<CycleStatus, 'active'>, endedOn: string) => Promise<void>
  completeReminder: (c: GardenCycle, key: string, due: string) => Promise<void>
  addTask: (c: GardenCycle, title: string, due: string) => Promise<void>
  setTaskDone: (r: CareRecord, done: boolean) => Promise<void>
  removeCare: (r: CareRecord) => Promise<void>
  addHealth: (c: GardenCycle, e: NewHealthEntry) => Promise<void>
  removeHealth: (e: HealthEntry) => Promise<void>
  addHarvest: (c: GardenCycle, h: NewHarvest) => Promise<void>
  removeHarvest: (h: HarvestRecord) => Promise<void>
}

const Ctx = createContext<GrowerCtx | null>(null)
const EMPTY: GrowerData = { places: [], cycles: [], care: [], health: [], harvests: [], names: {} }

/** Grower records for the current workspace. Mounted inside AppProvider, keyed by workspace. */
export function GrowerProvider({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const { identity } = useSession()
  const { state, roomVersion, refreshRoom } = useApp()
  const repo = identity!.grower
  const [data, setData] = useState<GrowerData>(EMPTY)
  const [status, setStatus] = useState<GrowerCtx['status']>('loading')
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let live = true
    repo.load(workspaceId)
      .then((d) => { if (live) { setData(d); setStatus('ready'); setError(null) } })
      .catch((e: Error) => { if (live) { setError(e.message); setStatus('error') } })
    return () => { live = false }
    // roomVersion: the dashboard changed the crops on the racks.
  }, [repo, workspaceId, tick, roomVersion])

  const custom = state.customPresets
  const presetOf = useCallback((c: GardenCycle) => PRESET_MAP[c.presetId] ?? custom.find((p) => p.id === c.presetId) ?? null, [custom])

  const value = useMemo<GrowerCtx>(() => {
    const patch = (f: (d: GrowerData) => GrowerData) => setData(f)
    const swap = <T extends { id: string }>(list: T[], x: T) => list.map((y) => (y.id === x.id ? x : y))
    return {
      status, error, data, presetOf,
      reload: () => { setStatus('loading'); setTick((n) => n + 1) },
      placeOf: (c) => {
        const p = data.places.find((x) => x.zoneId === c.zoneId)
        // A crop on several rack tiers names them all.
        return p && c.tiers && c.tiers.length > 1 ? { ...p, zoneName: c.tiers.join(', ') } : p
      },
      createCycle: async (input) => {
        const c = await repo.createCycle(workspaceId, input)
        patch((d) => ({ ...d, cycles: [...d.cycles, c] }))
        await refreshRoom().catch(() => {})
        return c
      },
      endCycle: async (c, s, on) => {
        const x = await repo.endCycle(workspaceId, c, s, on)
        patch((d) => ({ ...d, cycles: swap(d.cycles, x) }))
        await refreshRoom().catch(() => {})
      },
      completeReminder: async (c, key, due) => {
        const r = await repo.completeReminder(workspaceId, c, key, due)
        patch((d) => ({ ...d, care: [...d.care, r] }))
      },
      addTask: async (c, title, due) => {
        const r = await repo.addTask(workspaceId, c, title, due)
        patch((d) => ({ ...d, care: [...d.care, r] }))
      },
      setTaskDone: async (r, done) => {
        const x = await repo.setTaskDone(workspaceId, r, done)
        patch((d) => ({ ...d, care: swap(d.care, x) }))
      },
      removeCare: async (r) => {
        await repo.removeCare(workspaceId, r)
        patch((d) => ({ ...d, care: d.care.filter((x) => x.id !== r.id) }))
      },
      addHealth: async (c, e) => {
        const h = await repo.addHealth(workspaceId, c, e)
        patch((d) => ({ ...d, health: [...d.health, h] }))
        await refreshRoom().catch(() => {})
      },
      removeHealth: async (e) => {
        await repo.removeHealth(workspaceId, e)
        patch((d) => ({ ...d, health: d.health.filter((x) => x.id !== e.id) }))
      },
      addHarvest: async (c, h) => {
        const x = await repo.addHarvest(workspaceId, c, h)
        patch((d) => ({ ...d, harvests: [...d.harvests, x] }))
      },
      removeHarvest: async (h) => {
        await repo.removeHarvest(workspaceId, h)
        patch((d) => ({ ...d, harvests: d.harvests.filter((x) => x.id !== h.id) }))
      },
    }
  }, [status, error, data, presetOf, repo, workspaceId, refreshRoom])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useGrower() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useGrower outside GrowerProvider')
  return c
}
