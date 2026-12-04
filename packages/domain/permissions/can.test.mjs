// Run: node --experimental-strip-types --test can.test.mjs   (Node 22.6+)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { can, canAnywhere } from './can.ts'
import { PERMISSIONS, ROLE_PERMISSIONS } from './catalog.ts'

const g = (permission, scopeType, facilityId = null, roomId = null) => ({ permission, scopeType, facilityId, roomId })

test('workspace grant covers every target', () => {
  const grants = [g('lighting.control', 'workspace')]
  assert.equal(can(grants, 'lighting.control'), true)
  assert.equal(can(grants, 'lighting.control', { facilityId: 'f1', roomId: 'r1' }), true)
  assert.equal(can(grants, 'irrigation.control'), false)
})

test('facility grant covers only that facility', () => {
  const grants = [g('plant.update', 'facility', 'f1')]
  assert.equal(can(grants, 'plant.update', { facilityId: 'f1', roomId: 'r9' }), true)
  assert.equal(can(grants, 'plant.update', { facilityId: 'f2' }), false)
  assert.equal(can(grants, 'plant.update'), false, 'not workspace-wide')
})

test('room grant covers only that room', () => {
  const grants = [g('harvest.record', 'room', 'f1', 'r1')]
  assert.equal(can(grants, 'harvest.record', { facilityId: 'f1', roomId: 'r1' }), true)
  assert.equal(can(grants, 'harvest.record', { facilityId: 'f1', roomId: 'r2' }), false)
  assert.equal(can(grants, 'harvest.record', { facilityId: 'f1' }), false, 'not the whole facility')
  assert.equal(canAnywhere(grants, 'harvest.record'), true)
})

test('TypeScript catalogue matches the SQL migration exactly', () => {
  const sql = readFileSync(new URL('../../../server/supabase/migrations/20261204000200_roles_permissions_rls.sql', import.meta.url), 'utf8')
  const sqlPerms = [...sql.slice(0, sql.indexOf('create table public.roles')).matchAll(/\('([a-z_]+\.[a-z_.]+)',\s+'/g)].map((m) => m[1])
  assert.deepEqual([...PERMISSIONS], sqlPerms)
  for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
    const fromSql = [...sql.matchAll(new RegExp(`\\('${role}', '([a-z_.]+)'\\)`, 'g'))].map((m) => m[1])
    assert.deepEqual([...perms], fromSql, role)
  }
})

test('matrix rules from the plan hold', () => {
  assert.ok(!ROLE_PERMISSIONS.manager.includes('lighting.control'), 'Managers have no hardware control')
  assert.ok(!ROLE_PERMISSIONS.manager.includes('irrigation.control'))
  assert.ok(!ROLE_PERMISSIONS.operator.includes('lighting.configure'), 'Operators control but do not configure')
  assert.ok(!ROLE_PERMISSIONS.individual_grower.includes('automation.manage'), 'Automation is Engineer-only')
  assert.deepEqual(Object.entries(ROLE_PERMISSIONS).filter(([, p]) => p.includes('automation.manage')).map(([r]) => r), ['engineer'])
})
