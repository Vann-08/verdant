import {
  Activity, BarChart3, Boxes, Building2, CalendarClock, CalendarDays, ClipboardCheck, ClipboardList, Cpu, Droplets, FileBarChart,
  FlaskConical, Gauge, Globe2, Grid3x3, HeartPulse, Home, KeyRound, Layers, Leaf, LineChart, ListChecks, type LucideIcon,
  Radio, ScrollText, Settings2, ShieldCheck, Sprout, Stethoscope, SunMedium, ThermometerSun, TrendingUp, Users, Wheat, Workflow, Zap,
} from 'lucide-react'
import type { BuiltInRole, Permission } from '@verdant/domain/permissions'
import type { PageKey } from '../domain/types'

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
  | { kind: 'page'; page: PageKey }
  | { kind: 'role-page'; page: RolePage }
  | { kind: 'planned'; phase: number; summary: string }

/** Pages added for the role experiences. Phases 3 to 5 add more. `phase: 0` = planned, not yet scheduled. */
export type RolePage = 'permissions-matrix'

const page = (p: PageKey): View => ({ kind: 'page', page: p })
const planned = (phase: number, summary: string): View => ({ kind: 'planned', phase, summary })

export const NAVIGATION: Record<Experience, NavItem[]> = {
  grower: [
    { key: 'garden', label: 'My Garden', icon: Home, view: page('overview'), tab: true },
    { key: 'plants', label: 'My Plants', icon: Leaf, view: page('growth'), permission: 'plant.read', tab: true },
    { key: 'explore', label: 'Explore Plants', icon: Sprout, view: page('library') },
    { key: 'cycles', label: 'Growing Cycles', icon: CalendarDays, view: planned(3, 'Every crop you are growing at once, each with its own planting date, phase and harvest window.'), permission: 'growing_cycle.update' },
    { key: 'care', label: 'Care Schedule', icon: ListChecks, view: planned(3, 'Watering, light and check-up reminders generated from each plant preset, ticked off as you go.'), permission: 'task.complete', tab: true },
    { key: 'health', label: 'Plant Health', icon: HeartPulse, view: planned(3, 'Photo diary and symptom checks per plant, with manual readings for growers without sensors.'), permission: 'activity.log', tab: true },
    { key: 'harvest', label: 'Harvest', icon: Wheat, view: planned(3, 'Forecast harvest dates and record what you picked, by weight and quality.'), permission: 'harvest.record' },
  ],
  operator: [
    { key: 'overview', label: 'Overview', icon: Gauge, view: page('overview'), tab: true },
    { key: 'rooms', label: 'Growing Rooms', icon: Building2, view: planned(4, 'Every room you are assigned to, with its climate, crops and open alerts side by side.'), permission: 'facility.read' },
    { key: 'zones', label: 'Growing Zones', icon: Grid3x3, view: planned(4, 'Zone by zone: what is planted, readings against targets, and the rack and level it sits on.'), permission: 'facility.read', tab: true },
    { key: 'plants', label: 'Plant Management', icon: Sprout, view: page('library'), permission: 'plant.read' },
    { key: 'activities', label: 'Daily Activities', icon: ClipboardCheck, view: planned(4, 'The shift task list: assigned work, what is overdue, and a log of what was done where.'), permission: 'activity.log', tab: true },
    { key: 'environment', label: 'Environmental Monitoring', icon: ThermometerSun, view: page('environment'), permission: 'sensor.read', tab: true },
    { key: 'schedule', label: 'Growing Schedule', icon: CalendarClock, view: page('lighting'), permission: 'lighting.read' },
    { key: 'harvests', label: 'Harvest Records', icon: Wheat, view: planned(4, 'Harvests per zone and crop with weight, grade and who recorded them.'), permission: 'harvest.record' },
  ],
  manager: [
    { key: 'business', label: 'Business Overview', icon: TrendingUp, view: planned(4, 'Output per facility, upcoming harvests, and energy and water used per kilogram.'), permission: 'analytics.read', tab: true },
    { key: 'facilities', label: 'Facility Management', icon: Building2, view: planned(4, 'Add and arrange facilities, rooms, zones, racks and levels.'), permission: 'facility.manage' },
    { key: 'production', label: 'Production Analytics', icon: BarChart3, view: page('analytics'), permission: 'analytics.read', tab: true },
    { key: 'forecast', label: 'Harvest Forecast', icon: CalendarDays, view: planned(4, 'Expected harvests by week and crop, against what is planted today.'), permission: 'analytics.read', tab: true },
    { key: 'resources', label: 'Resource Consumption', icon: Zap, view: planned(4, 'Electricity and water by facility and crop, with cost per kilogram.'), permission: 'analytics.read' },
    { key: 'people', label: 'Employee Management', icon: Users, view: planned(4, 'Invite people, give them roles and limit them to a facility or room.'), permission: 'users.manage' },
    { key: 'reports', label: 'Reports', icon: FileBarChart, view: planned(4, 'Weekly and monthly production reports to export.'), permission: 'report.export', tab: true },
  ],
  engineer: [
    { key: 'technical', label: 'Technical Overview', icon: Cpu, view: planned(5, 'Device health, data freshness and open faults across the facility.'), permission: 'device.read', tab: true },
    { key: 'telemetry', label: 'Sensor Telemetry', icon: Activity, view: page('environment'), permission: 'sensor.read', tab: true },
    { key: 'devices', label: 'Device Management', icon: Boxes, view: planned(5, 'Register ESP32 nodes, light drivers and pumps, and place them down to rack and level.'), permission: 'device.read', tab: true },
    { key: 'lighting', label: 'Lighting Configuration', icon: SunMedium, view: page('lighting'), permission: 'lighting.read' },
    { key: 'irrigation', label: 'Irrigation Control', icon: Droplets, view: page('irrigation'), permission: 'irrigation.control' },
    { key: 'automation', label: 'Automation Rules', icon: Workflow, view: planned(5, 'If-this-then-that rules within each device’s safety limits.'), permission: 'automation.manage' },
    { key: 'mqtt', label: 'MQTT Monitoring', icon: Radio, view: planned(5, 'Live topics and messages from connected devices, once real hardware is attached.'), permission: 'device.read' },
    { key: 'calibration', label: 'Calibration', icon: FlaskConical, view: planned(5, 'Compare a sensor with a reference reading and save the offset, recorded in the audit log.'), permission: 'sensor.calibrate' },
    { key: 'diagnostics', label: 'System Diagnostics', icon: Stethoscope, view: page('settings'), permission: 'device.read', tab: true },
  ],
  admin: [
    { key: 'organizations', label: 'Organizations', icon: Globe2, view: planned(0, 'Every organization on the platform, its plan and its owners.'), tab: true },
    { key: 'users', label: 'Users', icon: Users, view: planned(0, 'Look up accounts and their memberships.'), tab: true },
    { key: 'roles', label: 'Roles & Permissions', icon: KeyRound, view: { kind: 'role-page', page: 'permissions-matrix' }, tab: true },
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
