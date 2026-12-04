import type { BuiltInRole, PermissionGrant } from '@verdant/domain/permissions'

/**
 * Data-access contracts. Pages and stores talk only to these interfaces, never
 * to Supabase or localStorage directly, so the same UI runs in:
 *   - local mode: no account, data stays in this browser (VERDANT v1 behaviour)
 *   - cloud mode: Supabase sign-in, data in the user's workspaces
 */

export type DataMode = 'local' | 'cloud'

export interface SessionUser {
  id: string
  email: string
  displayName: string
}

export interface WorkspaceSummary {
  id: string
  kind: 'personal' | 'organization'
  name: string
}

export interface IdentityRepo {
  readonly mode: DataMode
  /** Current user, or null when signed out. Local mode has a fixed local user. */
  currentUser(): Promise<SessionUser | null>
  /** Calls back whenever the user signs in or out. Returns an unsubscribe function. */
  onUserChange(cb: (user: SessionUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  /** Resolves `needsConfirmation: true` when the project requires email confirmation. */
  signUp(email: string, password: string, displayName: string): Promise<{ needsConfirmation: boolean }>
  signOut(): Promise<void>
  listWorkspaces(): Promise<WorkspaceSummary[]>
  /** What the user may do in a workspace. For shaping the UI only; the server re-checks. */
  myPermissions(workspaceId: string): Promise<PermissionGrant[]>
  createOrganization(name: string): Promise<string>
  /** Built-in roles the user holds in a workspace (any scope). Decides which experiences they can open. */
  myRoles(workspaceId: string): Promise<BuiltInRole[]>
  isPlatformAdmin(): Promise<boolean>
}

/**
 * Per-workspace app state (growing cycle, targets, lighting, irrigation,
 * settings, custom presets). Phase 1 keeps it in this browser for every
 * workspace; Phases 3 and 4 move each part into its own server table.
 */
export interface WorkspaceStateRepo {
  load(workspaceId: string): unknown
  /** Throws when storage is full or blocked. */
  save(workspaceId: string, state: unknown): void
}
