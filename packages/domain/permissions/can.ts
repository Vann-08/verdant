import type { Permission } from './catalog.ts'

/**
 * One row of `my_permissions(workspace)` from the database: a permission the
 * signed-in user holds, and how far it reaches.
 */
export interface PermissionGrant {
  permission: Permission
  scopeType: 'workspace' | 'facility' | 'room'
  facilityId: string | null
  roomId: string | null
}

/** Where an action happens. Leave out the levels that do not apply. */
export interface Target {
  facilityId?: string | null
  roomId?: string | null
}

/**
 * Mirrors the database's has_perm(): a workspace grant covers everything,
 * a facility grant covers that facility and all inside it, a room grant
 * covers that room and all inside it.
 *
 * UI ONLY. Use it to hide or disable controls. The server re-checks every
 * request with row-level security, so a wrong answer here can only ever
 * hide a button that would have worked, or show one the server refuses.
 */
export function can(grants: readonly PermissionGrant[], permission: Permission, target: Target = {}): boolean {
  return grants.some((g) => {
    if (g.permission !== permission) return false
    if (g.scopeType === 'workspace') return true
    if (g.scopeType === 'facility') return !!target.facilityId && g.facilityId === target.facilityId
    return !!target.roomId && g.roomId === target.roomId
  })
}

/** True when the user holds the permission anywhere in the workspace (for showing a menu item). */
export function canAnywhere(grants: readonly PermissionGrant[], permission: Permission): boolean {
  return grants.some((g) => g.permission === permission)
}
