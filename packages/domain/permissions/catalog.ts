/**
 * Permission keys and built-in role bundles. Generated from the Phase 1 migration;
 * can.test.mjs fails if the two drift apart.
 *
 * The app uses these ONLY to decide what to show. The database's row-level
 * security policies are the real check.
 */

export const PERMISSIONS = [
  'workspace.manage',
  'facility.read',
  'facility.manage',
  'plant.read',
  'plant.create',
  'plant.update',
  'preset.manage',
  'growing_cycle.create',
  'growing_cycle.update',
  'activity.log',
  'task.complete',
  'task.assign',
  'harvest.record',
  'sensor.read',
  'sensor.calibrate',
  'lighting.read',
  'lighting.control',
  'lighting.configure',
  'irrigation.control',
  'irrigation.configure',
  'device.read',
  'device.configure',
  'automation.manage',
  'analytics.read',
  'report.export',
  'users.manage',
  'roles.manage',
  'audit.read',
] as const

export type Permission = (typeof PERMISSIONS)[number]

export type BuiltInRole = 'individual_grower' | 'operator' | 'manager' | 'engineer'

export const ROLE_PERMISSIONS: Record<BuiltInRole, readonly Permission[]> = {
  individual_grower: ['workspace.manage', 'facility.read', 'facility.manage', 'plant.read', 'plant.create', 'plant.update', 'preset.manage', 'growing_cycle.create', 'growing_cycle.update', 'activity.log', 'task.complete', 'task.assign', 'harvest.record', 'sensor.read', 'sensor.calibrate', 'lighting.read', 'lighting.control', 'lighting.configure', 'irrigation.control', 'irrigation.configure', 'device.read', 'device.configure', 'analytics.read', 'report.export', 'users.manage', 'audit.read'],
  operator: ['facility.read', 'plant.read', 'plant.create', 'plant.update', 'growing_cycle.create', 'growing_cycle.update', 'activity.log', 'task.complete', 'harvest.record', 'sensor.read', 'lighting.read', 'lighting.control', 'irrigation.control', 'device.read', 'analytics.read'],
  manager: ['workspace.manage', 'facility.read', 'facility.manage', 'plant.read', 'plant.create', 'plant.update', 'preset.manage', 'growing_cycle.create', 'growing_cycle.update', 'activity.log', 'task.complete', 'task.assign', 'harvest.record', 'sensor.read', 'lighting.read', 'device.read', 'analytics.read', 'report.export', 'users.manage', 'roles.manage', 'audit.read'],
  engineer: ['facility.read', 'plant.read', 'activity.log', 'task.complete', 'sensor.read', 'sensor.calibrate', 'lighting.read', 'lighting.control', 'lighting.configure', 'irrigation.control', 'irrigation.configure', 'device.read', 'device.configure', 'automation.manage', 'analytics.read', 'audit.read'],
}
