import { supabaseEng } from './supabaseEng'
import { supabaseOrg } from './supabaseOrg'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { BuiltInRole, Permission, PermissionGrant } from '@verdant/domain/permissions'
import { supabaseGrower } from './supabaseGrower'
import { supabaseLayout } from './supabaseLayout'
import type { IdentityRepo, SessionUser, WorkspaceSummary } from './types'

/**
 * Cloud mode. Uses only the public anon key: every query runs as the signed-in
 * user and is filtered by the row-level security policies in
 * server/supabase/migrations. Never put the service-role key in the app.
 */
export function supabaseIdentity(url: string, anonKey: string): IdentityRepo {
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } })

  const toUser = (u: User | null | undefined): SessionUser | null =>
    u ? { id: u.id, email: u.email ?? '', displayName: (u.user_metadata?.display_name as string | undefined) ?? (u.email ?? '').split('@')[0] } : null

  const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

  return {
    mode: 'cloud',
    async currentUser() {
      const { data, error } = await sb.auth.getSession()
      fail(error)
      return toUser(data.session?.user)
    },
    onUserChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      fail(error)
    },
    async signUp(email, password, displayName) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin } })
      fail(error)
      return { needsConfirmation: !data.session }
    },
    async signOut() {
      const { error } = await sb.auth.signOut()
      fail(error)
    },
    async listWorkspaces() {
      const { data, error } = await sb.from('workspaces').select('id, kind, name').order('kind', { ascending: false }).order('name')
      fail(error)
      return (data ?? []) as WorkspaceSummary[]
    },
    async myPermissions(workspaceId) {
      const { data, error } = await sb.rpc('my_permissions', { ws: workspaceId })
      fail(error)
      return ((data ?? []) as { permission: Permission; scope_type: PermissionGrant['scopeType']; facility_id: string | null; room_id: string | null }[])
        .map((r) => ({ permission: r.permission, scopeType: r.scope_type, facilityId: r.facility_id, roomId: r.room_id }))
    },
    async myRoles(workspaceId) {
      const { data, error } = await sb.rpc('my_roles', { ws: workspaceId })
      fail(error)
      return [...new Set(((data ?? []) as { role_key: string }[]).map((r) => r.role_key))]
        .filter((k): k is BuiltInRole => ['individual_grower', 'operator', 'manager', 'engineer'].includes(k))
    },
    async isPlatformAdmin() {
      const { data, error } = await sb.rpc('is_platform_admin')
      fail(error)
      return data === true
    },
    async createOrganization(name) {
      const { data, error } = await sb.rpc('create_organization', { org_name: name })
      fail(error)
      return data as string
    },
    grower: supabaseGrower(sb),
    org: supabaseOrg(sb),
    eng: supabaseEng(sb),
    layout: supabaseLayout(sb),
  }
}
