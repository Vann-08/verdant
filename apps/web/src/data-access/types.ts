import type { BuiltInRole, PermissionGrant } from '@verdant/domain/permissions'
import type { CareRecord, CycleStatus, GardenCycle, GrowerData, HarvestRecord, HealthEntry, NewCycle, NewHarvest, NewHealthEntry } from '../domain/grower'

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
  /** Grower records (Phase 3) in the same backend as this identity. */
  readonly grower: GrowerRepo
}

/**
 * Growing cycles, care, plant health and harvests (Phase 3). In cloud mode
 * these are server tables under row-level security; in local mode they stay
 * in this browser. Methods throw with a readable message when refused.
 */
export interface GrowerRepo {
  load(workspaceId: string): Promise<GrowerData>
  createCycle(workspaceId: string, input: NewCycle): Promise<GardenCycle>
  endCycle(workspaceId: string, cycle: GardenCycle, status: Exclude<CycleStatus, 'active'>, endedOn: string): Promise<GardenCycle>
  /** Marks a generated reminder done. */
  completeReminder(workspaceId: string, cycle: GardenCycle, taskKey: string, dueOn: string): Promise<CareRecord>
  addTask(workspaceId: string, cycle: GardenCycle, title: string, dueOn: string): Promise<CareRecord>
  /** Ticks a custom task on or off. */
  setTaskDone(workspaceId: string, record: CareRecord, done: boolean): Promise<CareRecord>
  /** Deletes a custom task, or un-does a completed reminder. */
  removeCare(workspaceId: string, record: CareRecord): Promise<void>
  addHealth(workspaceId: string, cycle: GardenCycle, entry: NewHealthEntry): Promise<HealthEntry>
  removeHealth(workspaceId: string, entry: HealthEntry): Promise<void>
  addHarvest(workspaceId: string, cycle: GardenCycle, record: NewHarvest): Promise<HarvestRecord>
  removeHarvest(workspaceId: string, record: HarvestRecord): Promise<void>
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
