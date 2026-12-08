import type { BuiltInRole, PermissionGrant } from '@verdant/domain/permissions'
import type { Person, Scope, Structure } from '../domain/org'
import type { Calibration, Device, DeviceLimits, EngineeringData, NewDevice, Rule, RuleInput } from '../domain/engineering'
import type { GrowingCycle, Observation, RackDef } from '../domain/types'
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
  /** The growing room's racks and the crops on them, shared by everyone in the workspace. */
  readonly room: RoomRepo
}

/** What is on the racks, as the server has it. */
export interface RoomSnapshot {
  /** Null when the workspace has not saved a layout yet. */
  layout: RackDef[] | null
  /** Active cycles on the racks, each with the tiers it covers and its growth log. */
  cycles: GrowingCycle[]
  leadId: string | null
}

export interface PlantInput {
  presetId: string
  presetName: string
  plantCount: number
  plantingDate: string
  tiers: string[]
  lead: boolean
}

/**
 * The dashboard's growing room. Cloud mode keeps the rack layout (table
 * room_layouts), the crops on the racks (growing_cycles with tiers, the same
 * rows the Grower pages use) and their growth logs (plant_health) on the
 * server; every tier is a growing zone named after it. Local mode keeps all of
 * it in the app state in this browser: `shared` is false and load() returns null.
 */
export interface RoomRepo {
  readonly shared: boolean
  /** Null when the server has no rack tables yet (migrations not run). */
  load(workspaceId: string): Promise<RoomSnapshot | null>
  /** Throws a readable message when refused. */
  saveLayout(workspaceId: string, racks: RackDef[]): Promise<void>
  /** Plants a crop on tiers; crops on those tiers give them up, and end when none are left. */
  plant(workspaceId: string, input: PlantInput): Promise<void>
  endCycle(workspaceId: string, cycleId: string): Promise<void>
  setLead(workspaceId: string, cycleId: string): Promise<void>
  addObservation(workspaceId: string, cycleId: string, obs: Observation): Promise<void>
  removeObservation(workspaceId: string, observationId: string): Promise<void>
  /**
   * Sensor nodes, lights, pumps and fans registered in the dashboard's room
   * (the same rows as Device Management), each with the rack tier it sits on,
   * or null for room level. Null when the room is not known yet (no layout
   * saved, or migrations not run).
   */
  devices(workspaceId: string): Promise<RoomDevices | null>
}

export interface RoomDevices {
  facilityId: string
  roomId: string
  /** Tier name (such as "A1") to the growing zone that stands for it. */
  tierZones: Record<string, string>
  devices: (Device & { tier: string | null })[]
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
