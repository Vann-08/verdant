import { localEng } from './localEng'
import { localOrg } from './localOrg'
import { ROLE_PERMISSIONS, type PermissionGrant } from '@verdant/domain/permissions'
import { localGrower } from './localGrower'
import type { IdentityRepo, SessionUser, WorkspaceStateRepo, WorkspaceSummary } from './types'

/** The one workspace that exists in local mode. Its id keeps v1's storage key. */
export const LOCAL_WORKSPACE_ID = 'local'

const LOCAL_USER: SessionUser = { id: 'local-user', email: '', displayName: '' }
const LOCAL_WORKSPACE: WorkspaceSummary = { id: LOCAL_WORKSPACE_ID, kind: 'personal', name: 'My Garden' }

/** No account, one personal workspace, everything an Individual Grower may do. */
export const localIdentity: IdentityRepo = {
  mode: 'local',
  currentUser: async () => LOCAL_USER,
  onUserChange: () => () => {},
  signIn: async () => { throw new Error('Sign-in is not available in local mode.') },
  signUp: async () => { throw new Error('Sign-up is not available in local mode.') },
  signOut: async () => {},
  listWorkspaces: async () => [LOCAL_WORKSPACE],
  // Local mode is a single-person demo: every experience is open so each can be
  // tried without an account. Nothing here is a security boundary.
  myPermissions: async (): Promise<PermissionGrant[]> =>
    [...new Set(Object.values(ROLE_PERMISSIONS).flat())].map((permission) => ({ permission, scopeType: 'workspace', facilityId: null, roomId: null })),
  myRoles: async () => ['individual_grower', 'operator', 'manager', 'engineer'],
  isPlatformAdmin: async () => true,
  createOrganization: async () => { throw new Error('Organizations need an account. Connect Supabase to create one.') },
  grower: localGrower,
  org: localOrg,
  eng: localEng,
  // Racks, crops and growth logs live in the app state saved by browserState below.
  room: {
    shared: false,
    load: async () => null,
    saveLayout: async () => {}, plant: async () => {}, endCycle: async () => {}, setLead: async () => {},
    addObservation: async () => {}, removeObservation: async () => {},
    // Local zones are named after the tiers, so a device's zone is its tier.
    async sensors(ws) {
      const { zones } = await localOrg.structure(ws)
      const { devices } = await localEng.load(ws)
      return {
        facilityId: 'local-facility', roomId: 'local-room',
        tierZones: Object.fromEntries(zones.map((z) => [z.id, z.id])),
        devices: devices.filter((d) => d.kind === 'sensor_node' && d.status === 'registered' && d.roomId === 'local-room')
          .map((d) => ({ ...d, tier: d.zoneId })),
      }
    },
  },
}

/** v1 stored everything under this key. Local mode keeps using it, so nothing moves. */
export const V1_STORAGE_KEY = 'verdant.state.v1'
const keyFor = (workspaceId: string) => (workspaceId === LOCAL_WORKSPACE_ID ? V1_STORAGE_KEY : `verdant.state.v2.${workspaceId}`)
const importedKey = 'verdant.v1-imported-to'

export const browserState: WorkspaceStateRepo = {
  load(workspaceId) {
    try {
      const raw = localStorage.getItem(keyFor(workspaceId))
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  save(workspaceId, state) {
    localStorage.setItem(keyFor(workspaceId), JSON.stringify(state))
  },
}

/**
 * On the first cloud sign-in, copy the v1 browser data into the user's
 * personal workspace so nobody starts from scratch. The v1 copy is kept,
 * never deleted, and the import happens only once per browser.
 */
export function importV1Into(workspaceId: string): boolean {
  try {
    if (localStorage.getItem(importedKey)) return false
    const v1 = localStorage.getItem(V1_STORAGE_KEY)
    if (!v1 || localStorage.getItem(keyFor(workspaceId))) return false
    localStorage.setItem(keyFor(workspaceId), v1)
    localStorage.setItem(importedKey, workspaceId)
    return true
  } catch {
    return false
  }
}
