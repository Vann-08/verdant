import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type {
  ConnectionState, EnvironmentTargets, GrowingCycle, IrrigationConfig, LightingConfig, LightingProfileKey,
  Observation, PlantId, PlantPreset, SensorSnapshot, Settings,
} from '../domain/types'
import { PRESETS, PRESET_MAP, findPreset } from '../data/presets'
import { sensorSource, type SimContext } from '../services/sensors'
import { DEFAULT_SETTINGS, defaultCycle, irrigationFromPreset, lightingFromPreset, SPECTRA, targetsFromPreset } from './defaults'
import { browserState } from '../data-access'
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
  cycle: GrowingCycle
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
}

type Action =
  | { type: 'activate'; input: ActivationInput }
  | { type: 'targets'; patch: Partial<EnvironmentTargets> }
  | { type: 'targets/reset' }
  | { type: 'lighting'; patch: Partial<LightingConfig> }
  | { type: 'lighting/profile'; profile: LightingProfileKey }
  | { type: 'irrigation'; patch: Partial<IrrigationConfig> }
  | { type: 'irrigation/run' }
  | { type: 'observation/add'; obs: Observation }
  | { type: 'observation/remove'; id: string }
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

function initialState(): AppState {
  const preset = PRESET_MAP.lettuce
  return {
    cycle: defaultCycle(),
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
      return {
        ...s,
        cycle: {
          id: uid(), presetId: p.id, plantingDate: i.plantingDate, plantCount: i.plantCount, zoneIds: i.zoneIds,
          activatedAt: new Date().toISOString(), observations: [],
        },
        targets: targetsFromPreset(p, s.targets.airflowPct),
        lighting: {
          ...lightingFromPreset(p, 'vegetative', s.lighting),
          ppfd: i.ppfd, photoperiod: i.photoperiod, startTime: i.startTime,
          profile: isPreset ? 'vegetative' : 'custom',
        },
        irrigation: { ...irrigationFromPreset(p, s.irrigation), intervalMin: i.intervalMin, durationSec: i.durationSec },
        notices: [
          { id: uid(), at: new Date().toISOString(), tone: 'success' as const, title: '{name} preset activated', body: '{n} plants in {zones}. Planted {date}. Targets, lighting and irrigation updated.', vars: { name: p.commonName, n: i.plantCount, zones: i.zoneIds.join(', '), date: i.plantingDate }, read: false },
          ...s.notices,
        ].slice(0, 40),
      }
    }
    case 'targets':
      return { ...s, targets: { ...s.targets, ...a.patch, source: 'manual' } }
    case 'targets/reset':
      return { ...s, targets: targetsFromPreset(findPreset(s.cycle.presetId, s.customPresets), s.targets.airflowPct) }
    case 'lighting': {
      const touchesRecipe = 'ppfd' in a.patch || 'photoperiod' in a.patch
      return { ...s, lighting: { ...s.lighting, ...a.patch, ...(touchesRecipe ? { profile: 'custom' as const } : {}) } }
    }
    case 'lighting/profile': {
      const p = findPreset(s.cycle.presetId, s.customPresets)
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
      return { ...s, cycle: { ...s.cycle, observations: [...s.cycle.observations, a.obs].sort((x, y) => x.date.localeCompare(y.date)) } }
    case 'observation/remove':
      return { ...s, cycle: { ...s.cycle, observations: s.cycle.observations.filter((o) => o.id !== a.id) } }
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
      const live = s.cycle.presetId === a.preset.id && s.targets.source === 'preset'
      return { ...s, customPresets, targets: live ? targetsFromPreset(a.preset, s.targets.airflowPct) : s.targets }
    }
    case 'preset/delete':
      if (s.cycle.presetId === a.id) return s
      return { ...s, customPresets: s.customPresets.filter((p) => p.id !== a.id) }
  }
}

/** Reads one workspace's saved state through the data-access layer, falling back to defaults. */
function load(workspaceId: string): AppState {
  try {
    const parsed = browserState.load(workspaceId) as AppState | null
    if (parsed) {
      const custom = Array.isArray(parsed?.customPresets) ? parsed.customPresets : []
      if (parsed?.cycle?.presetId && (PRESET_MAP[parsed.cycle.presetId] || custom.some((p) => p.id === parsed.cycle.presetId))) {
        const out: AppState = { ...initialState(), ...parsed, customPresets: custom, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } }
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
  preset: PlantPreset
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
  const [live, setLive] = useState<Live>({ snapshot: null, connection: 'degraded', lastUpdate: null })
  const [storageError, setStorageError] = useState<string | null>(null)
  const preset = findPreset(state.cycle.presetId, state.customPresets)
  const presets = useMemo(() => [...PRESETS, ...state.customPresets], [state.customPresets])

  // Persist configuration (not live readings).
  useEffect(() => {
    try {
      browserState.save(workspaceId, state)
      setStorageError(null)
    } catch {
      setStorageError('Browser storage is full. Remove a few observation photos to keep saving changes.')
    }
  }, [state, workspaceId])

  const stateRef = useRef(state)
  stateRef.current = state
  const simContext = useCallback((): SimContext => {
    const s = stateRef.current
    return { preset: findPreset(s.cycle.presetId, s.customPresets), cycle: s.cycle, targets: s.targets, lighting: s.lighting, irrigation: s.irrigation, fault: s.settings.simulateFault }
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

  const value = useMemo(() => ({ state, preset, presets, dispatch, live, simContext, storageError }), [state, preset, presets, live, simContext, storageError])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export function useApp() {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}

/** Derived values used across pages. */
export function useDerived() {
  const { state, preset } = useApp()
  const progress = cycleProgress(state.cycle, preset)
  const dli = calcDLI(state.lighting.ppfd, state.lighting.photoperiod)
  return { progress, dli }
}
