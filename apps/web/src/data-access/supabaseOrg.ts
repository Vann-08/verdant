import type { SupabaseClient } from '@supabase/supabase-js'
import type { Grant, Person, Scope, Structure } from '../domain/org'
import type { OrgRepo } from './types'

type Row = Record<string, unknown>
const TABLE = { facility: 'facilities', room: 'growing_rooms', zone: 'growing_zones' } as const

function fail(e: { message: string; code?: string } | null): void {
  if (!e) return
  if (e.code === '42501' || /row-level security/i.test(e.message)) throw new Error('Your role does not allow this here.')
  if (e.code === '23503') throw new Error('Growing cycles are recorded here, so it cannot be deleted. Rename it instead.')
  if (e.code === '23505') throw new Error('This is already recorded.')
  throw new Error(e.message)
}

const scopeCols = (s: Scope) => ({
  scope_type: s.type,
  facility_id: s.type === 'workspace' ? null : s.facilityId ?? null,
  room_id: s.type === 'room' ? s.roomId ?? null : null,
})

/** Cloud mode. Row-level security and the Phase 4 functions decide what is allowed. */
export function supabaseOrg(sb: SupabaseClient): OrgRepo {
  let roleIds: Promise<Record<string, string>> | null = null
  const roleId = async (key: string) => {
    roleIds ??= Promise.resolve(sb.from('roles').select('id, key').is('workspace_id', null)).then(({ data, error }) => {
      fail(error)
      return Object.fromEntries(((data ?? []) as Row[]).map((r) => [r.key as string, r.id as string]))
    })
    const id = (await roleIds)[key]
    if (!id) throw new Error('Unknown role')
    return id
  }
  const one = async (q: PromiseLike<{ error: { message: string; code?: string } | null; count?: number | null }>) => {
    const { error, count } = await q
    fail(error)
    if (count === 0) throw new Error('Your role does not allow this here.')
  }
  return {
    editable: true,
    async structure(ws) {
      const [f, r, z] = await Promise.all([
        sb.from('facilities').select('id, name').eq('workspace_id', ws).order('name'),
        sb.from('growing_rooms').select('id, facility_id, name').eq('workspace_id', ws).order('name'),
        sb.from('growing_zones').select('id, facility_id, room_id, name, area_m2').eq('workspace_id', ws).order('name'),
      ])
      for (const x of [f, r, z]) fail(x.error)
      const out: Structure = {
        facilities: ((f.data ?? []) as Row[]).map((x) => ({ id: x.id as string, name: x.name as string })),
        rooms: ((r.data ?? []) as Row[]).map((x) => ({ id: x.id as string, facilityId: x.facility_id as string, name: x.name as string })),
        zones: ((z.data ?? []) as Row[]).map((x) => ({ id: x.id as string, facilityId: x.facility_id as string, roomId: x.room_id as string, name: x.name as string, areaM2: x.area_m2 == null ? null : Number(x.area_m2) })),
      }
      return out
    },
    addFacility: (ws, name) => one(sb.from('facilities').insert({ workspace_id: ws, name })),
    addRoom: (ws, facilityId, name) => one(sb.from('growing_rooms').insert({ workspace_id: ws, facility_id: facilityId, name })),
    addZone: (ws, facilityId, roomId, name, areaM2) => one(sb.from('growing_zones').insert({ workspace_id: ws, facility_id: facilityId, room_id: roomId, name, area_m2: areaM2 })),
    rename: (kind, id, name) => one(sb.from(TABLE[kind]).update({ name }, { count: 'exact' }).eq('id', id)),
    remove: (kind, id) => one(sb.from(TABLE[kind]).delete({ count: 'exact' }).eq('id', id)),
    async people(ws) {
      const [p, g] = await Promise.all([
        sb.rpc('workspace_people', { ws }),
        sb.from('role_grants').select('id, user_id, scope_type, facility_id, room_id, roles(key)').eq('workspace_id', ws),
      ])
      fail(p.error); fail(g.error)
      const grants = new Map<string, Grant[]>()
      for (const x of (g.data ?? []) as Row[]) {
        const list = grants.get(x.user_id as string) ?? []
        list.push({ id: x.id as string, roleKey: ((x.roles as Row | null)?.key as string) ?? '', scope: { type: x.scope_type as Scope['type'], facilityId: (x.facility_id as string | null) ?? null, roomId: (x.room_id as string | null) ?? null } })
        grants.set(x.user_id as string, list)
      }
      return ((p.data ?? []) as Row[]).map((x): Person => ({
        userId: x.user_id as string, displayName: (x.display_name as string) || '', email: (x.email as string) ?? '', joinedAt: x.joined_at as string, isOwner: x.is_owner === true,
        grants: grants.get(x.user_id as string) ?? [],
      }))
    },
    async addPerson(ws, email, roleKey, scope) {
      const c = scopeCols(scope)
      const { error } = await sb.rpc('add_member_by_email', { ws, member_email: email, role_key: roleKey, scope: c.scope_type, fac: c.facility_id, room: c.room_id })
      fail(error)
    },
    async grant(ws, userId, roleKey, scope) {
      await one(sb.from('role_grants').insert({ workspace_id: ws, user_id: userId, role_id: await roleId(roleKey), ...scopeCols(scope) }))
    },
    revoke: (grantId) => one(sb.from('role_grants').delete({ count: 'exact' }).eq('id', grantId)),
    removePerson: (ws, userId) => one(sb.from('workspace_members').delete({ count: 'exact' }).eq('workspace_id', ws).eq('user_id', userId)),
  }
}
