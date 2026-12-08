import type { SupabaseClient } from '@supabase/supabase-js'
import type { Calibration, Device, DeviceLimits, Rule, SensorMetric } from '../domain/engineering'
import type { EngineeringRepo } from './types'

type Row = Record<string, unknown>

function fail(e: { message: string; code?: string } | null): void {
  if (!e) return
  if (e.code === '42501' || /row-level security/i.test(e.message)) throw new Error('Your role does not allow this here.')
  if (e.code === '23505') throw new Error('This is already recorded.')
  if (e.code === '23503') throw new Error('Automation rules still use this device.')
  throw new Error(e.message) // the database's own safety messages are written for people
}

export const toDevice = (r: Row): Device => ({
  id: r.id as string, facilityId: r.facility_id as string, roomId: r.room_id as string, zoneId: (r.zone_id as string | null) ?? null,
  kind: r.kind as Device['kind'], name: r.name as string, model: (r.model as string | null) ?? null, hardwareId: (r.hardware_id as string | null) ?? null,
  position: (r.position as string | null) ?? null, metrics: (r.metrics as SensorMetric[]) ?? [], limits: (r.limits as DeviceLimits) ?? {},
  status: r.status as Device['status'], lastSeenAt: (r.last_seen_at as string | null) ?? null, createdAt: r.created_at as string,
})
const toCal = (r: Row): Calibration => ({
  id: r.id as string, deviceId: r.device_id as string, metric: r.metric as SensorMetric, referenceValue: Number(r.reference_value),
  deviceValue: Number(r.device_value), offset: Number(r.offset), note: (r.note as string | null) ?? null, recordedBy: r.recorded_by as string, createdAt: r.created_at as string,
})
const toRule = (r: Row): Rule => ({
  id: r.id as string, facilityId: r.facility_id as string, roomId: r.room_id as string, name: r.name as string, enabled: r.enabled as boolean,
  metric: r.metric as SensorMetric, op: r.op as Rule['op'], threshold: Number(r.threshold), action: r.action as Rule['action'],
  deviceId: (r.device_id as string | null) ?? null, actionValue: r.action_value == null ? null : Number(r.action_value),
  cooldownMinutes: r.cooldown_minutes as number, updatedAt: r.updated_at as string,
})

/** Cloud mode. Row-level security and the Phase 5 triggers enforce permissions and safety limits. */
export function supabaseEng(sb: SupabaseClient): EngineeringRepo {
  return {
    async load(ws) {
      const [d, c, r] = await Promise.all([
        sb.from('devices').select('*').eq('workspace_id', ws).order('name'),
        sb.from('sensor_calibrations').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }),
        sb.from('automation_rules').select('*').eq('workspace_id', ws).order('name'),
      ])
      for (const x of [d, c, r]) fail(x.error)
      return { devices: ((d.data ?? []) as Row[]).map(toDevice), calibrations: ((c.data ?? []) as Row[]).map(toCal), rules: ((r.data ?? []) as Row[]).map(toRule) }
    },
    async addDevice(ws, x) {
      const { data, error } = await sb.from('devices').insert({
        workspace_id: ws, facility_id: x.facilityId, room_id: x.roomId, zone_id: x.zoneId, kind: x.kind, name: x.name, model: x.model,
        hardware_id: x.hardwareId, position: x.position, metrics: x.metrics, limits: x.limits,
      }).select().single()
      fail(error)
      return toDevice(data as Row)
    },
    async updateDevice(device, patch) {
      const { data, error } = await sb.from('devices').update(patch).eq('id', device.id).select().single()
      fail(error)
      return toDevice(data as Row)
    },
    async addCalibration(ws, device, c) {
      const { data, error } = await sb.from('sensor_calibrations').insert({
        workspace_id: ws, facility_id: device.facilityId, room_id: device.roomId, device_id: device.id,
        metric: c.metric, reference_value: c.referenceValue, device_value: c.deviceValue, note: c.note,
      }).select().single()
      fail(error)
      return toCal(data as Row)
    },
    async saveRule(ws, r, id) {
      const row = {
        workspace_id: ws, facility_id: r.facilityId, room_id: r.roomId, name: r.name, enabled: r.enabled, metric: r.metric, op: r.op,
        threshold: r.threshold, action: r.action, device_id: r.deviceId, action_value: r.actionValue, cooldown_minutes: r.cooldownMinutes,
      }
      const q = id ? sb.from('automation_rules').update(row).eq('id', id) : sb.from('automation_rules').insert(row)
      const { data, error } = await q.select().single()
      fail(error)
      return toRule(data as Row)
    },
    async deleteRule(rule) {
      const { error, count } = await sb.from('automation_rules').delete({ count: 'exact' }).eq('id', rule.id)
      fail(error)
      if (count === 0) throw new Error('Your role does not allow this here.')
    },
  }
}
