import type { Structure } from '../domain/org'
import { ZONES } from '../lib/horticulture'
import type { OrgRepo } from './types'

/** Local mode: the v1 rack, one person, nothing to manage. */
const STRUCTURE: Structure = {
  facilities: [{ id: 'local-facility', name: 'Home' }],
  rooms: [{ id: 'local-room', facilityId: 'local-facility', name: 'Growing room' }],
  zones: ZONES.map((z) => ({ id: z.id, facilityId: 'local-facility', roomId: 'local-room', name: `Zone ${z.id}`, areaM2: z.areaM2 })),
}
const needsAccount = async () => { throw new Error('Organizations need an account. Connect Supabase to create one.') }

export const localOrg: OrgRepo = {
  editable: false,
  structure: async () => STRUCTURE,
  addFacility: needsAccount, addRoom: needsAccount, addZone: needsAccount, rename: needsAccount, remove: needsAccount,
  people: async () => [],
  addPerson: needsAccount, grant: needsAccount, revoke: needsAccount, removePerson: needsAccount,
}
