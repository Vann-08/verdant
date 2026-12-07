import type { BuiltInRole, PermissionGrant } from '@verdant/domain/permissions'
import type { Person, Scope, Structure } from '../domain/org'
import type { Calibration, Device, DeviceLimits, EngineeringData, NewDevice, Rule, RuleInput } from '../domain/engineering'
import type { RackDef } from '../domain/types'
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
  /** Facility layout and people (Phase 4). */
  readonly org: OrgRepo
  /** Devices, calibrations and automation rules (Phase 5). */
  readonly eng: EngineeringRepo
  /** The growing room's rack layout, shared by everyone in the workspace. */
  readonly layout: LayoutRepo
}

/**
 * Rack layout of the dashboard's growing room. Cloud mode keeps one layout
 * per workspace on the server (table room_layouts); local mode keeps it with
 * the rest of the app state in this browser, so load() returns null there.
 */
export interface LayoutRepo {
  /** Saved layout, or null when the workspace has none yet. */
  load(workspaceId: string): Promise<RackDef[] | null>
  /** Throws a readable message when refused. */
  save(workspaceId: string, racks: RackDef[]): Promise<void>
}

/** Devices, calibrations and automation rules (Phase 5). Nothing here reaches hardware. */
export interface EngineeringRepo {
  load(workspaceId: string): Promise<EngineeringData>
  addDevice(workspaceId: string, d: NewDevice): Promise<Device>
  updateDevice(device: Device, patch: { name?: string; position?: string | null; limits?: DeviceLimits; status?: Device['status'] }): Promise<Device>
  addCalibration(workspaceId: string, device: Device, c: Pick<Calibration, 'metric' | 'referenceValue' | 'deviceValue' | 'note'>): Promise<Calibration>
  saveRule(workspaceId: string, rule: RuleInput, id?: string): Promise<Rule>
  deleteRule(rule: Rule): Promise<void>
}

/**
 * The organization's layout and its people (Phase 4). Local mode has one fixed
 * room and one person, so `editable` is false there.
 */
export interface OrgRepo {
  readonly editable: boolean
  structure(workspaceId: string): Promise<Structure>
  addFacility(workspaceId: string, name: string): Promise<void>
  addRoom(workspaceId: string, facilityId: string, name: string): Promise<void>
  addZone(workspaceId: string, facilityId: string, roomId: string, name: string, areaM2: number | null): Promise<void>
  rename(kind: 'facility' | 'room' | 'zone', id: string, name: string): Promise<void>
  remove(kind: 'facility' | 'room' | 'zone', id: string): Promise<void>
  people(workspaceId: string): Promise<Person[]>
  addPerson(workspaceId: string, email: string, roleKey: string, scope: Scope): Promise<void>
  grant(workspaceId: string, userId: string, roleKey: string, scope: Scope): Promise<void>
  revoke(grantId: string): Promise<void>
  removePerson(workspaceId: string, userId: string): Promise<void>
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
