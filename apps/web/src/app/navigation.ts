import {
  LayoutGrid,
  Activity, BarChart3, Boxes, Building2, CalendarClock, CalendarDays, ClipboardCheck, ClipboardList, Cpu, Droplets, FileBarChart,
  Fan, FlaskConical, Gauge, Globe2, Grid3x3, HeartPulse, Home, KeyRound, Layers, Leaf, LineChart, ListChecks, type LucideIcon,
  Radar, Radio, ScrollText, Settings2, ShieldCheck, Sprout, Stethoscope, SunMedium, ThermometerSun, TrendingUp, Users, Wheat, Workflow, Zap,
} from 'lucide-react'
import type { BuiltInRole, Permission } from '@verdant/domain/permissions'
import type { PageKey } from '../domain/types'
import type { PageMode } from '../components/ui/PageMode'

/** The five experiences. Each built-in role opens one; Admin comes from platform_admins. */
export type Experience = 'grower' | 'operator' | 'manager' | 'engineer' | 'admin'

export const EXPERIENCE_OF_ROLE: Record<BuiltInRole, Experience> = {
  individual_grower: 'grower', operator: 'operator', manager: 'manager', engineer: 'engineer',
}

export const EXPERIENCES: { key: Experience; label: string; blurb: string }[] = [
  { key: 'grower', label: 'Grower', blurb: 'My garden and plant care' },
  { key: 'operator', label: 'Operator', blurb: 'Daily growing operations' },
  { key: 'manager', label: 'Manager', blurb: 'Production and business' },
  { key: 'engineer', label: 'Engineer', blurb: 'Sensors, devices, automation' },
  { key: 'admin', label: 'Platform Admin', blurb: 'Accounts and platform settings' },
]

/**
 * A screen in a role's menu. `view` is the page that renders it: one of the
 * existing VERDANT pages, a new role page, or a planned screen (`phase`) that
 * shows what it will do until its phase ships.
 */
export interface NavItem {
  key: string // route slug, unique within the experience
  label: string
  icon: LucideIcon
  view: View
  /** Shown only to people who hold this permission somewhere in the workspace. */
  permission?: Permission
  /** One of the (at most four) items in the phone tab bar. */
  tab?: boolean
}

export type View =
  | { kind: 'page'; page: PageKey; mode?: PageMode }
  | { kind: 'role-page'; page: RolePage }
  | { kind: 'planned'; phase: number; summary: string }

/** Pages added for the role experiences. Phases 3 to 5 add more. `phase: 0` = planned, not yet scheduled. */
export type RolePage =
  | 'permissions-matrix' | 'rack-layout' | 'room-sensors' | 'room-actuators' | 'grower-cycles' | 'grower-care' | 'grower-health' | 'grower-harvest'
  | 'ops-rooms' | 'ops-zones' | 'ops-activities' | 'ops-harvests'
  | 'mgr-business' | 'mgr-facilities' | 'mgr-forecast' | 'mgr-resources' | 'mgr-people' | 'mgr-reports'
  | 'eng-technical' | 'eng-devices' | 'eng-automation' | 'eng-mqtt' | 'eng-calibration'

const page = (p: PageKey, mode?: PageMode): View => ({ kind: 'page', page: p, mode })
const role = (p: RolePage): View => ({ kind: 'role-page', page: p })
const planned = (phase: number, summary: string): View => ({ kind: 'planned', phase, summary })

export const NAVIGATION: Record<Experience, NavItem[]> = {
  grower: [
    { key: 'garden', label: 'My Garden', icon: Home, view: page('overview'), tab: true },
    { key: 'plants', label: 'My Plants', icon: Leaf, view: page('growth'), permission: 'plant.read', tab: true },
    { key: 'explore', label: 'Explore Plants', icon: Sprout, view: page('library') },
    { key: 'cycles', label: 'Growing Cycles', icon: CalendarDays, view: role('grower-cycles'), permission: 'plant.read' },
    { key: 'racks', label: 'Rack Layout', icon: LayoutGrid, view: role('rack-layout'), permission: 'facility.manage' },
    { key: 'sensors', label: 'Sensors', icon: Radar, view: role('room-sensors'), permission: 'device.read' },
    { key: 'actuators', label: 'Actuators', icon: Fan, view: role('room-actuators'), permission: 'device.read' },
    { key: 'care', label: 'Care Schedule', icon: ListChecks, view: role('grower-care'), permission: 'task.complete', tab: true },
    { key: 'health', label: 'Plant Health', icon: HeartPulse, view: role('grower-health'), permission: 'activity.log', tab: true },
    { key: 'harvest', label: 'Harvest', icon: Wheat, view: role('grower-harvest'), permission: 'harvest.record' },
  ],
  operator: [
    { key: 'overview', label: 'Overview', icon: Gauge, view: page('overview'), tab: true },
    { key: 'rooms', label: 'Growing Rooms', icon: Building2, view: role('ops-rooms'), permission: 'facility.read' },
    { key: 'zones', label: 'Growing Zones', icon: Grid3x3, view: role('ops-zones'), permission: 'facility.read', tab: true },
    { key: 'plants', label: 'Plant Management', icon: Sprout, view: page('library'), permission: 'plant.read' },
    { key: 'activities', label: 'Daily Activities', icon: ClipboardCheck, view: role('ops-activities'), permission: 'activity.log', tab: true },
    { key: 'environment', label: 'Environmental Monitoring', icon: ThermometerSun, view: page('environment'), permission: 'sensor.read', tab: true },
    { key: 'schedule', label: 'Growing Schedule', icon: CalendarClock, view: page('lighting', 'control'), permission: 'lighting.read' },
    { key: 'irrigation', label: 'Irrigation', icon: Droplets, view: page('irrigation', 'control'), permission: 'irrigation.control' },
    { key: 'harvests', label: 'Harvest Records', icon: Wheat, view: role('ops-harvests'), permission: 'harvest.record' },
  ],
  manager: [
    { key: 'business', label: 'Business Overview', icon: TrendingUp, view: role('mgr-business'), permission: 'analytics.read', tab: true },
    { key: 'facilities', label: 'Facility Management', icon: Building2, view: role('mgr-facilities'), permission: 'facility.manage' },
    { key: 'racks', label: 'Rack Layout', icon: LayoutGrid, view: role('rack-layout'), permission: 'facility.manage' },
    { key: 'sensors', label: 'Sensors', icon: Radar, view: role('room-sensors'), permission: 'device.read' },
    { key: 'actuators', label: 'Actuators', icon: Fan, view: role('room-actuators'), permission: 'device.read' },
    { key: 'production', label: 'Production Analytics', icon: BarChart3, view: page('analytics'), permission: 'analytics.read', tab: true },
    { key: 'forecast', label: 'Harvest Forecast', icon: CalendarDays, view: role('mgr-forecast'), permission: 'analytics.read', tab: true },
    { key: 'resources', label: 'Resource Consumption', icon: Zap, view: role('mgr-resources'), permission: 'analytics.read' },
    { key: 'people', label: 'Employee Management', icon: Users, view: role('mgr-people'), permission: 'users.manage' },
    { key: 'reports', label: 'Reports', icon: FileBarChart, view: role('mgr-reports'), permission: 'report.export', tab: true },
  ],
  engineer: [
    { key: 'technical', label: 'Technical Overview', icon: Cpu, view: role('eng-technical'), permission: 'device.read', tab: true },
    { key: 'telemetry', label: 'Sensor Telemetry', icon: Activity, view: page('environment'), permission: 'sensor.read', tab: true },
    { key: 'sensors', label: 'Sensors', icon: Radar, view: role('room-sensors'), permission: 'device.read' },
    { key: 'actuators', label: 'Actuators', icon: Fan, view: role('room-actuators'), permission: 'device.read' },
    { key: 'devices', label: 'Device Management', icon: Boxes, view: role('eng-devices'), permission: 'device.read', tab: true },
    { key: 'lighting', label: 'Lighting Configuration', icon: SunMedium, view: page('lighting', 'configure'), permission: 'lighting.configure' },
    { key: 'irrigation', label: 'Irrigation Configuration', icon: Droplets, view: page('irrigation', 'configure'), permission: 'irrigation.configure' },
    { key: 'automation', label: 'Automation Rules', icon: Workflow, view: role('eng-automation'), permission: 'automation.manage' },
    { key: 'mqtt', label: 'MQTT Monitoring', icon: Radio, view: role('eng-mqtt'), permission: 'device.read' },
    { key: 'calibration', label: 'Calibration', icon: FlaskConical, view: role('eng-calibration'), permission: 'sensor.calibrate' },
    { key: 'diagnostics', label: 'System Diagnostics', icon: Stethoscope, view: page('settings'), permission: 'device.read', tab: true },
  ],
  admin: [
    { key: 'organizations', label: 'Organizations', icon: Globe2, view: planned(0, 'Every organization on the platform, its plan and its owners.'), tab: true },
    { key: 'users', label: 'Users', icon: Users, view: planned(0, 'Look up accounts and their memberships.'), tab: true },
    { key: 'roles', label: 'Roles & Permissions', icon: KeyRound, view: role('permissions-matrix'), tab: true },
    { key: 'presets', label: 'Global Plant Presets', icon: Layers, view: page('library') },
    { key: 'config', label: 'Platform Configuration', icon: Settings2, view: planned(0, 'Sign-up rules, default presets and platform-wide limits.') },
    { key: 'audit', label: 'Audit Logs', icon: ScrollText, view: planned(0, 'Every change and hardware command, searchable by workspace, person and time.'), tab: true },
  ],
}

/** Small shared icons other modules use for experiences. */
export const EXPERIENCE_ICON: Record<Experience, LucideIcon> = {
  grower: Sprout, operator: ClipboardList, manager: LineChart, engineer: Cpu, admin: ShieldCheck,
}

export interface Route { experience: Experience; item: string }

/** Route format: #/<experience>/<item>. */
export function parseHash(hash: string): Partial<Route> & { legacy?: string } {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts.length >= 2 && (EXPERIENCES.some((e) => e.key === parts[0]))) return { experience: parts[0] as Experience, item: parts[1] }
  if (parts.length === 1 && EXPERIENCES.some((e) => e.key === parts[0])) return { experience: parts[0] as Experience }
  // v1 links such as #overview or #lighting
  if (parts.length === 1) return { legacy: parts[0] }
  return {}
}

export const toHash = (r: Route) => `#/${r.experience}/${r.item}`

/** Finds where a v1 page lives in an experience's menu. */
export function itemForPage(exp: Experience, p: PageKey): NavItem | undefined {
  return NAVIGATION[exp].find((i) => i.view.kind === 'page' && i.view.page === p)
}
