/** Phase 4: an organization's layout and its people, as managers edit them. */
export interface FacilityNode { id: string; name: string }
export interface RoomNode { id: string; facilityId: string; name: string }
export interface ZoneNode { id: string; facilityId: string; roomId: string; name: string; areaM2: number | null }
export interface Structure { facilities: FacilityNode[]; rooms: RoomNode[]; zones: ZoneNode[] }

export type ScopeType = 'workspace' | 'facility' | 'room'
export interface Scope { type: ScopeType; facilityId?: string | null; roomId?: string | null }

export interface Grant { id: string; roleKey: string; scope: Scope }

export interface Person {
  userId: string
  displayName: string
  email: string
  joinedAt: string
  /** Created the workspace. The owner cannot be removed, leave, or lose their starting role. */
  isOwner: boolean
  grants: Grant[]
}
