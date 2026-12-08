import type { SupabaseClient } from '@supabase/supabase-js'
import type { GrowingCycle, Observation } from '../domain/types'
import { parseLayout } from '../lib/layout'
import { daysBetween, parseISODate, toISODate } from '../lib/horticulture'
import type { RoomRepo, RoomSensors } from './types'
import { toDevice } from './supabaseEng'

type Row = Record<string, unknown>
type PgError = { message: string; code?: string } | null

const MISSING = /room_layouts|plant_on_tiers|set_lead_cycle|column .*tiers/i

/** Postgres messages are for developers; say what happened in plain words. */
function fail(e: PgError): void {
  if (!e) return
  if (e.code === '42501' || /row-level security|does not allow/i.test(e.message)) throw new Error('Your role does not allow this here.')
  if (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42703')
    throw new Error('The rack tables are missing. Run migrations 20261207000100 and 20261207000200 in Supabase.')
  const tier = /Tier (\w+) already has an active crop/.exec(e.message)
  if (tier) throw new Error(`Tier ${tier[1]} already has a crop. Reload and try again.`)
  throw new Error(e.message)
}

const toObservation = (r: Row, plantingDate: string): Observation => ({
  id: r.id as string,
  date: r.observed_on as string,
  dap: daysBetween(parseISODate(plantingDate), parseISODate(r.observed_on as string)),
  heightCm: r.height_cm == null ? undefined : Number(r.height_cm),
  leafCount: r.leaf_count == null ? undefined : Number(r.leaf_count),
  note: (r.note as string | null) ?? '',
  photo: (r.photo as string | null) ?? undefined,
})

/**
 * Cloud mode. The racks' crops are ordinary growing cycles (so the Grower
 * pages, care reminders and harvests see them); the dashboard's growth log
 * is their plant-health entries.
 */
export function supabaseRoom(sb: SupabaseClient): RoomRepo {
  return {
    shared: true,
    async load(ws) {
      const lay = await sb.from('room_layouts').select('racks, room_id, lead_cycle_id').eq('workspace_id', ws).maybeSingle()
      if (lay.error) {
        // Before the migrations run, keep using the browser copy.
        if (MISSING.test(lay.error.message) || lay.error.code === '42P01' || lay.error.code === 'PGRST205' || lay.error.code === '42703') return null
        fail(lay.error)
      }
      if (!lay.data) return { layout: null, cycles: [], leadId: null }
      const roomId = lay.data.room_id as string | null
      const layout = parseLayout(lay.data.racks)
      if (!roomId) return { layout, cycles: [], leadId: null }
      const cyc = await sb.from('growing_cycles').select('id, preset_id, planting_date, plant_count, tiers, created_at')
        .eq('workspace_id', ws).eq('room_id', roomId).eq('status', 'active').order('planting_date')
      fail(cyc.error)
      const rows = ((cyc.data ?? []) as Row[]).filter((r) => Array.isArray(r.tiers) && (r.tiers as string[]).length > 0)
      const ids = rows.map((r) => r.id as string)
      const health = ids.length
        ? await sb.from('plant_health').select('id, cycle_id, observed_on, height_cm, leaf_count, note, photo').in('cycle_id', ids).order('observed_on')
        : { data: [], error: null }
      fail(health.error)
      const byCycle = new Map<string, Row[]>()
      for (const h of (health.data ?? []) as Row[]) byCycle.set(h.cycle_id as string, [...(byCycle.get(h.cycle_id as string) ?? []), h])
      const cycles: GrowingCycle[] = rows.map((r) => ({
        id: r.id as string,
        presetId: r.preset_id as string,
        plantingDate: r.planting_date as string,
        plantCount: r.plant_count as number,
        zoneIds: r.tiers as string[],
        activatedAt: r.created_at as string,
        observations: (byCycle.get(r.id as string) ?? []).map((h) => toObservation(h, r.planting_date as string)),
      }))
      return { layout, cycles, leadId: (lay.data.lead_cycle_id as string | null) ?? null }
    },
    async saveLayout(ws, racks) {
      const { error } = await sb.from('room_layouts').upsert({ workspace_id: ws, racks }, { onConflict: 'workspace_id' })
      if (error && (error.code === '42501' || /row-level security/i.test(error.message))) throw new Error('Your role does not allow changing the rack layout.')
      fail(error)
    },
    async plant(ws, i) {
      const { error } = await sb.rpc('plant_on_tiers', {
        ws, p_preset_id: i.presetId, p_preset_name: i.presetName, p_plant_count: i.plantCount,
        p_planting_date: i.plantingDate, p_tiers: i.tiers, p_lead: i.lead,
      })
      fail(error)
    },
    async endCycle(ws, cycleId) {
      const c = await sb.from('growing_cycles').select('planting_date').eq('id', cycleId).single()
      fail(c.error)
      const today = toISODate(new Date())
      const on = (c.data!.planting_date as string) > today ? (c.data!.planting_date as string) : today
      const { error, count } = await sb.from('growing_cycles').update({ status: 'ended', ended_on: on }, { count: 'exact' })
        .eq('id', cycleId).eq('workspace_id', ws).eq('status', 'active')
      fail(error)
      if (count === 0) throw new Error('Your role does not allow this here.')
    },
    async setLead(ws, cycleId) {
      const { error } = await sb.rpc('set_lead_cycle', { ws, cycle: cycleId })
      fail(error)
    },
    async addObservation(ws, cycleId, o) {
      const c = await sb.from('growing_cycles').select('facility_id, room_id').eq('id', cycleId).single()
      fail(c.error)
      const { error } = await sb.from('plant_health').insert({
        workspace_id: ws, facility_id: c.data!.facility_id, room_id: c.data!.room_id, cycle_id: cycleId,
        observed_on: o.date, condition: 'good', symptoms: [],
        height_cm: o.heightCm ?? null, leaf_count: o.leafCount ?? null, note: o.note || null, photo: o.photo ?? null,
      })
      fail(error)
    },
    async removeObservation(ws, id) {
      const { error } = await sb.from('plant_health').delete().eq('id', id).eq('workspace_id', ws)
      fail(error)
    },
    async sensors(ws): Promise<RoomSensors | null> {
      const lay = await sb.from('room_layouts').select('facility_id, room_id').eq('workspace_id', ws).maybeSingle()
      if (lay.error) {
        if (MISSING.test(lay.error.message) || lay.error.code === '42P01' || lay.error.code === 'PGRST205' || lay.error.code === '42703') return null
        fail(lay.error)
      }
      const roomId = lay.data?.room_id as string | null | undefined
      if (!roomId) return null
      const [z, d] = await Promise.all([
        sb.from('growing_zones').select('id, rack_tier').eq('room_id', roomId).not('rack_tier', 'is', null),
        sb.from('devices').select('*').eq('workspace_id', ws).eq('room_id', roomId).eq('kind', 'sensor_node').eq('status', 'registered').order('name'),
      ])
      fail(z.error)
      fail(d.error)
      const tierOf = new Map(((z.data ?? []) as Row[]).map((r) => [r.id as string, r.rack_tier as string]))
      const tierZones: Record<string, string> = {}
      for (const [id, tier] of tierOf) tierZones[tier] = id
      return {
        facilityId: lay.data!.facility_id as string, roomId, tierZones,
        devices: ((d.data ?? []) as Row[]).map((r) => {
          const dev = toDevice(r)
          return { ...dev, tier: dev.zoneId ? tierOf.get(dev.zoneId) ?? null : null }
        }),
      }
    },
  }
}
