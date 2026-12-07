import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type {
  ConnectionState, EnvironmentTargets, GrowingCycle, IrrigationConfig, LightingConfig, LightingProfileKey,
  Observation, PlantId, PlantPreset, RackDef, SensorSnapshot, Settings, Zone,
} from '../domain/types'
import { PRESETS, PRESET_MAP, findPreset } from '../data/presets'
import { sensorSource, type SimContext } from '../services/sensors'
import { DEFAULT_SETTINGS, defaultCycle, irrigationFromPreset, lightingFromPreset, sampleSecondCycle, SPECTRA, targetsFromPreset } from './defaults'
import { browserState } from '../data-access'
import { useSession } from '../app/SessionProvider'
import { areaOf, DEFAULT_LAYOUT, parseLayout, plantedZones, sortZoneIds, zonesLost, zonesOf } from '../lib/layout'
import { sensorsFor, type SensorDef } from '../lib/facility'
import { calcDLI, cycleProgress } from '../lib/horticulture'

export interface Notice {
  id: string
  at: string
  tone: 'info' | 'success' | 'warn'
  /** English template, translated at render time with vars. */
  title: string
  body: string
  vars?: Record<string, string | number>
  read: boolean
}

export interface AppState {
  /** Every crop growing now, each on its own tiers. Never empty. */
  cycles: GrowingCycle[]
  /**
   * The cycle the room climate, lighting and irrigation follow. The room has
   * one air volume and one nutrient line, so one crop sets the targets.
   */
  leadId: string
  /** The racks in the growing room. */
  layout: RackDef[]
  targets: EnvironmentTargets
  lighting: LightingConfig
  irrigation: IrrigationConfig
  settings: Settings
  notices: Notice[]
  customPresets: PlantPreset[]
}

export interface ActivationInput {
  presetId: PlantId
  plantingDate: string
  plantCount: number
  zoneIds: string[]
  ppfd: number
  photoperiod: number
  startTime: string
  intervalMin: number
  durationSec: number
  /** Room climate, lighting and irrigation switch to this crop. */
  lead: boolean
}

type Action =
  | { type: 'activate'; input: ActivationInput }
  | { type: 'cycle/end'; id: string }
  | { type: 'cycle/lead'; id: string }
  | { type: 'layout'; racks: RackDef[]; force?: boolean }
  | { type: 'targets'; patch: Partial<EnvironmentTargets> }
  | { type: 'targets/reset' }
  | { type: 'lighting'; patch: Partial<LightingConfig> }
  | { type: 'lighting/profile'; profile: LightingProfileKey }
  | { type: 'irrigation'; patch: Partial<IrrigationConfig> }
  | { type: 'irrigation/run' }
  | { type: 'observation/add'; cycleId: string; obs: Observation }
  | { type: 'observation/remove'; cycleId: string; id: string }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'notice'; notice: Omit<Notice, 'id' | 'at' | 'read'> }
  | { type: 'notices/read' }
  | { type: 'reset' }
  | { type: 'preset/save'; preset: PlantPreset }
  | { type: 'preset/delete'; id: string }

const uid = () => Math.random().toString(36).slice(2, 10)

/** When the sample lettuce cycle moved into its vegetative phase, at lights-on. */
function vegetativeStart() {
  const cycle = defaultCycle()
  const p = PRESET_MAP.lettuce
  const dap = p.phases.slice(0, 2).reduce((s, x) => s + x.days, 0)
  const d = new Date(cycle.plantingDate + 'T06:00:00')
  d.setDate(d.getDate() + dap)
  return d.toISOString()
}

export const leadOf = (s: Pick<AppState, 'cycles' | 'leadId'>) => s.cycles.find((c) => c.id === s.leadId) ?? s.cycles[0]

/**
 * Takes tiers away from the cycles growing on them. A cycle keeps its plants
 * in proportion to the tiers it keeps; a cycle left with no tiers ends.
 */
function releaseZones(cycles: GrowingCycle[], zoneIds: string[]): GrowingCycle[] {
  return cycles.flatMap((c) => {
    const keep = c.zoneIds.filter((z) => !zoneIds.includes(z))
    if (keep.length === c.zoneIds.length) return [c]
    if (keep.length === 0) return []
    return [{ ...c, zoneIds: keep, plantCount: Math.max(1, Math.round((c.plantCount * keep.length) / c.zoneIds.length)) }]
  })
}

/** Room climate, lighting and irrigation from a crop's preset, keeping the schedule start and switches. */
function roomFor(s: AppState, p: PlantPreset): Pick<AppState, 'targets' | 'lighting' | 'irrigation'> {
  return {
    targets: targetsFromPreset(p, s.targets.airflowPct),
    lighting: lightingFromPreset(p, 'vegetative', s.lighting),
    irrigation: irrigationFromPreset(p, s.irrigation),
  }
}

const notice = (n: Omit<Notice, 'id' | 'at' | 'read'>): Notice => ({ ...n, id: uid(), at: new Date().toISOString(), read: false })

function initialState(): AppState {
  const preset = PRESET_MAP.lettuce
  const lead = defaultCycle()
  return {
    cycles: [lead, sampleSecondCycle()],
    leadId: lead.id,
    layout: DEFAULT_LAYOUT,
    targets: targetsFromPreset(preset),
    lighting: lightingFromPreset(preset, 'vegetative'),
    irrigation: irrigationFromPreset(preset),
    settings: DEFAULT_SETTINGS,
    customPresets: [],
    notices: [
      { id: uid(), at: new Date(Date.now() - 42 * 60000).toISOString(), tone: 'warn', title: 'Airflow on rack B below 0.30 m/s', body: 'Rack B sits between the other two racks and gets the least air exchange. Raise fan duty above 55 % if humidity on rack B keeps climbing.', read: false },
      { id: uid(), at: new Date(Date.now() - 3 * 3600000).toISOString(), tone: 'info', title: 'Nutrient top-up recorded', body: '120 L of fresh solution added to the main reservoir.', read: false },
      { id: uid(), at: vegetativeStart(), tone: 'success', title: 'Lettuce entered vegetative phase', body: 'Lighting moved from Seedling to Vegetative profile.', read: true },
    ],
  }
}

function reducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'activate': {
      const p = findPreset(a.input.presetId, s.customPresets)
      const i = a.input
      const isPreset = i.ppfd === p.light.vegetative.ppfd && i.photoperiod === p.light.vegetative.photoperiod
      const others = releaseZones(s.cycles, i.zoneIds)
      const cycle: GrowingCycle = {
        id: uid(), presetId: p.id, plantingDate: i.plantingDate, plantCount: i.plantCount, zoneIds: sortZoneIds(s.layout, i.zoneIds),
        activatedAt: new Date().toISOString(), observations: [],
      }
      // The new crop leads when asked, or when the crop that led has no tiers left.
      const lead = i.lead || !others.some((c) => c.id === s.leadId)
      const room = lead ? {
        targets: targetsFromPreset(p, s.targets.airflowPct),
        lighting: {
          ...lightingFromPreset(p, 'vegetative', s.lighting),
          ppfd: i.ppfd, photoperiod: i.photoperiod, startTime: i.startTime,
          profile: isPreset ? 'vegetative' as const : 'custom' as const,
        },
        irrigation: { ...irrigationFromPreset(p, s.irrigation), intervalMin: i.intervalMin, durationSec: i.durationSec },
      } : {}
      return {
        ...s,
        ...room,
        cycles: [...others, cycle],
        leadId: lead ? cycle.id : s.leadId,
        notices: [
          notice(lead
            ? { tone: 'success', title: '{name} preset activated', body: '{n} plants in {zones}. Planted {date}. Targets, lighting and irrigation updated.', vars: { name: p.commonName, n: i.plantCount, zones: cycle.zoneIds.join(', '), date: i.plantingDate } }
            : { tone: 'success', title: '{name} planted', body: '{n} plants in {zones}. Planted {date}. Room climate still follows {lead}.', vars: { name: p.commonName, n: i.plantCount, zones: cycle.zoneIds.join(', '), date: i.plantingDate, lead: findPreset(leadOf({ ...s, cycles: others }).presetId, s.customPresets).commonName } }),
          ...s.notices,
        ].slice(0, 40),
      }
    }
    case 'cycle/end': {
      const c = s.cycles.find((x) => x.id === a.id)
      if (!c || s.cycles.length <= 1) return s
      const cycles = s.cycles.filter((x) => x.id !== a.id)
      const p = findPreset(c.presetId, s.customPresets)
      const wasLead = leadOf(s).id === c.id
      const next = wasLead ? cycles[0] : leadOf(s)
      const np = findPreset(next.presetId, s.customPresets)
      return {
        ...s,
        ...(wasLead ? roomFor(s, np) : {}),
        cycles,
        leadId: next.id,
        notices: [notice({ tone: 'info', title: '{name} cycle ended', body: wasLead ? '{zones} are free. Room climate now follows {lead}.' : '{zones} are free.', vars: { name: p.commonName, zones: c.zoneIds.join(', '), lead: np.commonName } }), ...s.notices].slice(0, 40),
      }
    }
    case 'cycle/lead': {
      const c = s.cycles.find((x) => x.id === a.id)
      if (!c || c.id === leadOf(s).id) return s
      const p = findPreset(c.presetId, s.customPresets)
      return {
        ...s,
        ...roomFor(s, p),
        leadId: c.id,
        notices: [notice({ tone: 'info', title: 'Room climate now follows {name}', body: 'Targets, lighting and irrigation switched to the {name} preset.', vars: { name: p.commonName } }), ...s.notices].slice(0, 40),
      }
    }
    case 'layout': {
      const lost = zonesLost(s.cycles, a.racks)
      if (lost.length && !a.force) return s
      const keep = new Set(zonesOf(a.racks).map((z) => z.id))
      let cycles = releaseZones(s.cycles, lost)
      // A layout from the server can drop every planted tier; keep the leading crop on the first tier.
      if (cycles.length === 0) cycles = [{ ...leadOf(s), zoneIds: [[...keep][0]] }]
      return { ...s, layout: a.racks, cycles, leadId: cycles.some((c) => c.id === s.leadId) ? s.leadId : cycles[0].id }
    }
    case 'targets':
      return { ...s, targets: { ...s.targets, ...a.patch, source: 'manual' } }
    case 'targets/reset':
      return { ...s, targets: targetsFromPreset(findPreset(leadOf(s).presetId, s.customPresets), s.targets.airflowPct) }
    case 'lighting': {
      const touchesRecipe = 'ppfd' in a.patch || 'photoperiod' in a.patch
      return { ...s, lighting: { ...s.lighting, ...a.patch, ...(touchesRecipe ? { profile: 'custom' as const } : {}) } }
    }
    case 'lighting/profile': {
      const p = findPreset(leadOf(s).presetId, s.customPresets)
      if (a.profile === 'custom') return { ...s, lighting: { ...s.lighting, profile: 'custom', spectrum: s.lighting.spectrum } }
      const recipe = a.profile === 'flowering' ? p.light.flowering : p.light[a.profile]
      if (!recipe) return s
      return { ...s, lighting: { ...s.lighting, profile: a.profile, ppfd: recipe.ppfd, photoperiod: recipe.photoperiod, spectrum: SPECTRA[a.profile] } }
    }
    case 'irrigation':
      return { ...s, irrigation: { ...s.irrigation, ...a.patch } }
    case 'irrigation/run':
      return { ...s, irrigation: { ...s.irrigation, lastRunAt: new Date().toISOString() } }
    case 'observation/add':
      return { ...s, cycles: s.cycles.map((c) => (c.id === a.cycleId ? { ...c, observations: [...c.observations, a.obs].sort((x, y) => x.date.localeCompare(y.date)) } : c)) }
    case 'observation/remove':
      return { ...s, cycles: s.cycles.map((c) => (c.id === a.cycleId ? { ...c, observations: c.observations.filter((o) => o.id !== a.id) } : c)) }
    case 'settings':
      return { ...s, settings: { ...s.settings, ...a.patch } }
    case 'notice':
      return { ...s, notices: [{ ...a.notice, id: uid(), at: new Date().toISOString(), read: false }, ...s.notices].slice(0, 40) }
    case 'notices/read':
      return { ...s, notices: s.notices.map((n) => ({ ...n, read: true })) }
    case 'reset':
      return initialState()
    case 'preset/save': {
      const exists = s.customPresets.some((p) => p.id === a.preset.id)
      const customPresets = exists ? s.customPresets.map((p) => (p.id === a.preset.id ? a.preset : p)) : [...s.customPresets, a.preset]
      // Editing the plant that is growing right now refreshes preset-sourced targets.
      const live = leadOf(s).presetId === a.preset.id && s.targets.source === 'preset'
      return { ...s, customPresets, targets: live ? targetsFromPreset(a.preset, s.targets.airflowPct) : s.targets }
    }
    case 'preset/delete':
      if (s.cycles.some((c) => c.presetId === a.id)) return s
      return { ...s, customPresets: s.customPresets.filter((p) => p.id !== a.id) }
  }
}

/** Reads one workspace's saved state through the data-access layer, falling back to defaults. */
function load(workspaceId: string): AppState {
  try {
    const parsed = browserState.load(workspaceId) as (Partial<AppState> & { cycle?: GrowingCycle }) | null
    if (parsed) {
      const custom = Array.isArray(parsed?.customPresets) ? parsed.customPresets : []
      const known = (c: GrowingCycle | undefined): c is GrowingCycle =>
        !!c?.presetId && Array.isArray(c.zoneIds) && !!(PRESET_MAP[c.presetId] || custom.some((p) => p.id === c.presetId))
      const layout = parseLayout(parsed.layout) ?? DEFAULT_LAYOUT
      const ids = new Set(zonesOf(layout).map((z) => z.id))
      // Saved before several crops could grow at once: one cycle under "cycle".
      const saved = Array.isArray(parsed.cycles) ? parsed.cycles : parsed.cycle ? [parsed.cycle] : []
      const cycles = saved.filter(known).map((c) => ({ ...c, zoneIds: c.zoneIds.filter((z) => ids.has(z)), observations: c.observations ?? [] })).filter((c) => c.zoneIds.length)
      if (cycles.length) {
        const base = initialState()
        const { cycle: _legacy, ...rest } = parsed
        void _legacy
        const out: AppState = {
          ...base, ...rest, layout, cycles,
          leadId: cycles.some((c) => c.id === parsed.leadId) ? parsed.leadId! : cycles[0].id,
          customPresets: custom, settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        } as AppState
        // v1 sample data pushed more water per pulse than the reservoir held; correct it once.
        if (out.irrigation.tankCapacityL === 600 && out.irrigation.flowLpm === 4.5) out.irrigation = { ...out.irrigation, tankCapacityL: 1500, flowLpm: 2 }
        return out
      }
    }
  } catch { /* storage blocked or corrupt: fall back to defaults */ }
  return initialState()
}

interface Live {
  snapshot: SensorSnapshot | null
  connection: ConnectionState
  lastUpdate: number | null
}

interface Ctx {
  state: AppState
  /** The cycle the room climate follows. */
  cycle: GrowingCycle
  /** Its plant. */
  preset: PlantPreset
  /** Every tier of every rack. */
  zones: Zone[]
  /** Installed sensors for the current layout. */
  sensors: SensorDef[]
  /** A cycle's plant (falls back to the first preset if it was deleted). */
  presetOf: (c: GrowingCycle) => PlantPreset
  /** Saves a new rack layout (to the server in cloud mode). Throws a readable message when refused. */
  saveLayout: (racks: RackDef[]) => Promise<void>
  presets: PlantPreset[]
  dispatch: (a: Action) => void
  live: Live
  simContext: () => SimContext
  storageError: string | null
}

const AppCtx = createContext<Ctx | null>(null)

/** Mount with key={workspaceId} so switching workspace starts from that workspace's state. */
export function AppProvider({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, workspaceId, load)
  const { identity } = useSession()
  const layoutRepo = identity?.layout
  const [live, setLive] = useState<Live>({ snapshot: null, connection: 'degraded', lastUpdate: null })
  const [storageError, setStorageError] = useState<string | null>(null)
  const cycle = leadOf(state)
  const preset = findPreset(cycle.presetId, state.customPresets)
  const presets = useMemo(() => [...PRESETS, ...state.customPresets], [state.customPresets])
  const zones = useMemo(() => zonesOf(state.layout), [state.layout])
  const sensors = useMemo(() => sensorsFor(state.layout), [state.layout])
  const presetOf = useCallback((c: GrowingCycle) => findPreset(c.presetId, state.customPresets), [state.customPresets])

  // Persist configuration (not live readings).
  useEffect(() => {
    try {
      browserState.save(workspaceId, state)
      setStorageError(null)
    } catch {
      setStorageError('Browser storage is full. Remove a few observation photos to keep saving changes.')
    }
  }, [state, workspaceId])

  // Cloud mode: the workspace's saved layout wins over this browser's copy.
  useEffect(() => {
    if (!layoutRepo) return
    let live = true
    layoutRepo.load(workspaceId).then((racks) => {
      if (live && racks) dispatch({ type: 'layout', racks, force: true })
    }).catch(() => { /* keep the browser copy; Settings shows errors when saving */ })
    return () => { live = false }
  }, [layoutRepo, workspaceId])

  const saveLayout = useCallback(async (racks: RackDef[]) => {
    if (layoutRepo) await layoutRepo.save(workspaceId, racks)
    dispatch({ type: 'layout', racks })
  }, [layoutRepo, workspaceId])

  const stateRef = useRef(state)
  stateRef.current = state
  const simContext = useCallback((): SimContext => {
    const s = stateRef.current
    const lead = leadOf(s)
    // The simulated room sees every planted tier; growth follows the leading crop.
    const zoneIds = plantedZones(s.cycles)
    return {
      preset: findPreset(lead.presetId, s.customPresets),
      cycle: { ...lead, zoneIds, plantCount: s.cycles.reduce((n, c) => n + c.plantCount, 0) },
      areaM2: areaOf(zonesOf(s.layout), zoneIds),
      targets: s.targets, lighting: s.lighting, irrigation: s.irrigation, fault: s.settings.simulateFault,
    }
  }, [])

  useEffect(() => {
    const stop = sensorSource.connect(simContext, (snapshot, connection) => {
      setLive({ snapshot, connection, lastUpdate: connection === 'online' ? Date.now() : null })
    }, state.settings.pollSeconds * 1000)
    return stop
  }, [simContext, state.settings.pollSeconds])

  // Reflect fault toggle immediately rather than waiting for the next tick.
  useEffect(() => {
    if (state.settings.simulateFault) setLive((l) => ({ ...l, connection: 'offline' }))
  }, [state.settings.simulateFault])

  const value = useMemo(() => ({ state, cycle, preset, presets, zones, sensors, presetOf, saveLayout, dispatch, live, simContext, storageError }),
    [state, cycle, preset, presets, zones, sensors, presetOf, saveLayout, live, simContext, storageError])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export function useApp() {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}

/** Derived values used across pages. */
export function useDerived() {
  const { state, cycle, preset } = useApp()
  const progress = cycleProgress(cycle, preset)
  const dli = calcDLI(state.lighting.ppfd, state.lighting.photoperiod)
  return { progress, dli }
}
