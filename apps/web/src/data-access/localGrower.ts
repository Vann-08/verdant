import type { CareRecord, GardenCycle, GrowerData, HarvestRecord, HealthEntry, Place } from '../domain/grower'
import { DEFAULT_LAYOUT, parseLayout, zonesOf } from '../lib/layout'
import { browserState } from './local'
import type { GrowerRepo } from './types'

/**
 * Local mode keeps grower records in this browser, one key per workspace.
 * The places are the tiers of the room's rack layout (Settings → Rack layout):
 * one facility, one room, one zone per tier.
 */
const keyFor = (workspaceId: string) => `verdant.grower.v1.${workspaceId}`

export function localZones(ws: string) {
  const saved = browserState.load(ws) as { layout?: unknown } | null
  return zonesOf(parseLayout(saved?.layout) ?? DEFAULT_LAYOUT)
}

const localPlaces = (ws: string): Place[] => localZones(ws).map((z) => ({
  facilityId: 'local-facility', facilityName: 'Home',
  roomId: 'local-room', roomName: 'Growing room',
  zoneId: z.id, zoneName: `Zone ${z.id}`,
}))

type Stored = Omit<GrowerData, 'places' | 'names'>
const empty = (): Stored => ({ cycles: [], care: [], health: [], harvests: [] })

function read(ws: string): Stored {
  try {
    const raw = localStorage.getItem(keyFor(ws))
    if (!raw) return empty()
    const s = JSON.parse(raw) as Partial<Stored>
    return { cycles: s.cycles ?? [], care: s.care ?? [], health: s.health ?? [], harvests: s.harvests ?? [] }
  } catch {
    return empty()
  }
}

function write(ws: string, s: Stored) {
  try {
    localStorage.setItem(keyFor(ws), JSON.stringify(s))
  } catch {
    throw new Error('Browser storage is full or blocked. Remove some photos or allow site data, then try again.')
  }
}

function update(ws: string, f: (s: Stored) => Stored) { write(ws, f(read(ws))) }

const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const now = () => new Date().toISOString()

export const localGrower: GrowerRepo = {
  async load(ws) {
    return { places: localPlaces(ws), ...read(ws), names: {} }
  },
  async createCycle(ws, i) {
    const c: GardenCycle = {
      id: id(), facilityId: i.place.facilityId, roomId: i.place.roomId, zoneId: i.place.zoneId,
      presetId: i.presetId, presetName: i.presetName, name: i.name, plantCount: i.plantCount,
      plantingDate: i.plantingDate, status: 'active', endedOn: null, createdAt: now(),
    }
    update(ws, (s) => ({ ...s, cycles: [...s.cycles, c] }))
    return c
  },
  async endCycle(ws, cycle, status, endedOn) {
    const c = { ...cycle, status, endedOn }
    update(ws, (s) => ({ ...s, cycles: s.cycles.map((x) => (x.id === c.id ? c : x)) }))
    return c
  },
  async completeReminder(ws, cycle, taskKey, dueOn) {
    const s = read(ws)
    if (s.care.some((r) => r.cycleId === cycle.id && r.taskKey === taskKey)) throw new Error('This reminder is already done.')
    const r: CareRecord = { id: id(), cycleId: cycle.id, taskKey, title: null, dueOn, doneAt: now() }
    write(ws, { ...s, care: [...s.care, r] })
    return r
  },
  async addTask(ws, cycle, title, dueOn) {
    const r: CareRecord = { id: id(), cycleId: cycle.id, taskKey: 'custom', title, dueOn, doneAt: null }
    update(ws, (s) => ({ ...s, care: [...s.care, r] }))
    return r
  },
  async setTaskDone(ws, record, done) {
    const r = { ...record, doneAt: done ? now() : null }
    update(ws, (s) => ({ ...s, care: s.care.map((x) => (x.id === r.id ? r : x)) }))
    return r
  },
  async removeCare(ws, record) {
    update(ws, (s) => ({ ...s, care: s.care.filter((x) => x.id !== record.id) }))
  },
  async addHealth(ws, cycle, entry) {
    const h: HealthEntry = { ...entry, id: id(), cycleId: cycle.id, createdAt: now() }
    update(ws, (s) => ({ ...s, health: [...s.health, h] }))
    return h
  },
  async removeHealth(ws, entry) {
    update(ws, (s) => ({ ...s, health: s.health.filter((x) => x.id !== entry.id) }))
  },
  async addHarvest(ws, cycle, record) {
    const h: HarvestRecord = { ...record, id: id(), cycleId: cycle.id, createdAt: now() }
    update(ws, (s) => ({ ...s, harvests: [...s.harvests, h] }))
    return h
  },
  async removeHarvest(ws, record) {
    update(ws, (s) => ({ ...s, harvests: s.harvests.filter((x) => x.id !== record.id) }))
  },
}
