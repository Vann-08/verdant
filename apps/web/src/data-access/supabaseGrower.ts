import type { SupabaseClient } from '@supabase/supabase-js'
import type { CareRecord, Condition, GardenCycle, Grade, HarvestRecord, HealthEntry, Place, Symptom } from '../domain/grower'
import type { GrowerRepo } from './types'

/**
 * Cloud mode. Row-level security decides what each person sees and may
 * change (server/supabase/migrations/20261204000400_grower.sql). Who created
 * or recorded a row is set by the database, never sent from here.
 */
type Row = Record<string, unknown>
const num = (v: unknown) => (v == null ? undefined : Number(v))
const str = (v: unknown) => (v == null ? undefined : String(v))

const toCycle = (r: Row): GardenCycle => ({
  id: r.id as string, facilityId: r.facility_id as string, roomId: r.room_id as string, zoneId: r.zone_id as string,
  presetId: r.preset_id as string, presetName: r.preset_name as string, name: (r.name as string | null) ?? null,
  plantCount: r.plant_count as number, plantingDate: r.planting_date as string,
  status: r.status as GardenCycle['status'], endedOn: (r.ended_on as string | null) ?? null, createdAt: r.created_at as string, createdBy: str(r.created_by),
  tiers: Array.isArray(r.tiers) ? (r.tiers as string[]) : undefined,
})
const toCare = (r: Row): CareRecord => ({
  id: r.id as string, cycleId: r.cycle_id as string, taskKey: r.task_key as string, title: (r.title as string | null) ?? null,
  dueOn: r.due_on as string, doneAt: (r.done_at as string | null) ?? null, doneBy: (r.done_by as string | null) ?? null,
})
const toHealth = (r: Row): HealthEntry => ({
  id: r.id as string, cycleId: r.cycle_id as string, observedOn: r.observed_on as string,
  condition: r.condition as Condition, symptoms: (r.symptoms as Symptom[]) ?? [],
  heightCm: num(r.height_cm), leafCount: num(r.leaf_count),
  airTempC: num(r.air_temp_c), humidityPct: num(r.humidity_pct), ph: num(r.ph), ecMs: num(r.ec_ms), waterTempC: num(r.water_temp_c),
  note: str(r.note), photo: str(r.photo), createdAt: r.created_at as string, recordedBy: str(r.recorded_by),
})
const toHarvest = (r: Row): HarvestRecord => ({
  id: r.id as string, cycleId: r.cycle_id as string, harvestedOn: r.harvested_on as string, weightG: Number(r.weight_g),
  plantCount: num(r.plant_count), grade: r.grade as Grade, note: str(r.note), createdAt: r.created_at as string, recordedBy: str(r.recorded_by),
})

/** Postgres messages are for developers; say what happened in plain words. */
function fail(e: { message: string; code?: string } | null): void {
  if (!e) return
  if (e.code === '42501' || /row-level security/i.test(e.message)) throw new Error('Your role does not allow this here.')
  if (e.code === '23505') throw new Error('This is already recorded.')
  throw new Error(e.message)
}

const where = (c: GardenCycle, ws: string) => ({ workspace_id: ws, facility_id: c.facilityId, room_id: c.roomId, cycle_id: c.id })

export function supabaseGrower(sb: SupabaseClient): GrowerRepo {
  return {
    async load(ws) {
      const [zones, cycles, care, health, harvests, people] = await Promise.all([
        sb.from('growing_zones').select('id, name, room_id, facility_id, growing_rooms(name, facilities(name))').eq('workspace_id', ws).order('name'),
        sb.from('growing_cycles').select('*').eq('workspace_id', ws).order('planting_date'),
        sb.from('care_tasks').select('id, cycle_id, task_key, title, due_on, done_at, done_by').eq('workspace_id', ws),
        sb.from('plant_health').select('*').eq('workspace_id', ws).order('observed_on'),
        sb.from('harvests').select('*').eq('workspace_id', ws).order('harvested_on'),
        sb.from('profiles').select('id, display_name'),
      ])
      for (const r of [zones, cycles, care, health, harvests, people]) fail(r.error)
      const places: Place[] = ((zones.data ?? []) as Row[]).map((z) => ({
        zoneId: z.id as string, zoneName: z.name as string, roomId: z.room_id as string, facilityId: z.facility_id as string,
        roomName: ((z.growing_rooms as Row | null)?.name as string) ?? '',
        facilityName: (((z.growing_rooms as Row | null)?.facilities as Row | null)?.name as string) ?? '',
      }))
      return {
        places,
        cycles: ((cycles.data ?? []) as Row[]).map(toCycle),
        care: ((care.data ?? []) as Row[]).map(toCare),
        health: ((health.data ?? []) as Row[]).map(toHealth),
        harvests: ((harvests.data ?? []) as Row[]).map(toHarvest),
        names: Object.fromEntries(((people.data ?? []) as Row[]).map((p) => [p.id as string, (p.display_name as string) || ''])),
      }
    },
    async createCycle(ws, i) {
      const { data, error } = await sb.from('growing_cycles').insert({
        workspace_id: ws, facility_id: i.place.facilityId, room_id: i.place.roomId, zone_id: i.place.zoneId,
        preset_id: i.presetId, preset_name: i.presetName, name: i.name, plant_count: i.plantCount, planting_date: i.plantingDate,
      }).select().single()
      fail(error)
      return toCycle(data as Row)
    },
    async endCycle(_ws, cycle, status, endedOn) {
      const { data, error } = await sb.from('growing_cycles').update({ status, ended_on: endedOn }).eq('id', cycle.id).select().single()
      fail(error)
      return toCycle(data as Row)
    },
    async completeReminder(ws, cycle, taskKey, dueOn) {
      const { data, error } = await sb.from('care_tasks').insert({ ...where(cycle, ws), task_key: taskKey, due_on: dueOn, done_at: new Date().toISOString() }).select('id, cycle_id, task_key, title, due_on, done_at, done_by').single()
      fail(error)
      return toCare(data as Row)
    },
    async addTask(ws, cycle, title, dueOn) {
      const { data, error } = await sb.from('care_tasks').insert({ ...where(cycle, ws), task_key: 'custom', title, due_on: dueOn }).select('id, cycle_id, task_key, title, due_on, done_at, done_by').single()
      fail(error)
      return toCare(data as Row)
    },
    async setTaskDone(_ws, record, done) {
      const { data, error } = await sb.from('care_tasks').update({ done_at: done ? new Date().toISOString() : null }).eq('id', record.id).select('id, cycle_id, task_key, title, due_on, done_at, done_by').single()
      fail(error)
      return toCare(data as Row)
    },
    async removeCare(_ws, record) {
      const { error, count } = await sb.from('care_tasks').delete({ count: 'exact' }).eq('id', record.id)
      fail(error)
      if (count === 0) throw new Error('Your role does not allow this here.')
    },
    async addHealth(ws, cycle, e) {
      const { data, error } = await sb.from('plant_health').insert({
        ...where(cycle, ws), observed_on: e.observedOn, condition: e.condition, symptoms: e.symptoms,
        height_cm: e.heightCm ?? null, leaf_count: e.leafCount ?? null,
        air_temp_c: e.airTempC ?? null, humidity_pct: e.humidityPct ?? null, ph: e.ph ?? null, ec_ms: e.ecMs ?? null, water_temp_c: e.waterTempC ?? null,
        note: e.note || null, photo: e.photo ?? null,
      }).select().single()
      fail(error)
      return toHealth(data as Row)
    },
    async removeHealth(_ws, entry) {
      const { error, count } = await sb.from('plant_health').delete({ count: 'exact' }).eq('id', entry.id)
      fail(error)
      if (count === 0) throw new Error('Your role does not allow this here.')
    },
    async addHarvest(ws, cycle, h) {
      const { data, error } = await sb.from('harvests').insert({
        ...where(cycle, ws), harvested_on: h.harvestedOn, weight_g: h.weightG, plant_count: h.plantCount ?? null, grade: h.grade, note: h.note || null,
      }).select().single()
      fail(error)
      return toHarvest(data as Row)
    },
    async removeHarvest(_ws, record) {
      const { error, count } = await sb.from('harvests').delete({ count: 'exact' }).eq('id', record.id)
      fail(error)
      if (count === 0) throw new Error('Your role does not allow this here.')
    },
  }
}
