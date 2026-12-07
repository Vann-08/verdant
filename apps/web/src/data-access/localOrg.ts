import type { Structure } from '../domain/org'
import { localZones } from './localGrower'
import type { OrgRepo } from './types'

/** Local mode: the room's rack tiers, one person, nothing to manage. */
const structure = (ws: string): Structure => ({
  facilities: [{ id: 'local-facility', name: 'Home' }],
  rooms: [{ id: 'local-room', facilityId: 'local-facility', name: 'Growing room' }],
  zones: localZones(ws).map((z) => ({ id: z.id, facilityId: 'local-facility', roomId: 'local-room', name: `Zone ${z.id}`, areaM2: z.areaM2 })),
})
const needsAccount = async () => { throw new Error('Organizations need an account. Connect Supabase to create one.') }

export const localOrg: OrgRepo = {
  editable: false,
  structure: async (ws) => structure(ws),
  addFacility: needsAccount, addRoom: needsAccount, addZone: needsAccount, rename: needsAccount, remove: needsAccount,
  people: async () => [],
  addPerson: needsAccount, grant: needsAccount, revoke: needsAccount, removePerson: needsAccount,
}
