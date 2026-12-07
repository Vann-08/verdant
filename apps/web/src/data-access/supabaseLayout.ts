import type { SupabaseClient } from '@supabase/supabase-js'
import { parseLayout } from '../lib/layout'
import type { LayoutRepo } from './types'

/** Cloud mode: one row per workspace in room_layouts, guarded by row-level security. */
export function supabaseLayout(sb: SupabaseClient): LayoutRepo {
  return {
    async load(workspaceId) {
      const { data, error } = await sb.from('room_layouts').select('racks').eq('workspace_id', workspaceId).maybeSingle()
      // Before the migration runs the table does not exist; fall back to the browser copy.
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205' || /room_layouts/.test(error.message)) return null
        throw new Error(error.message)
      }
      return data ? parseLayout(data.racks) : null
    },
    async save(workspaceId, racks) {
      const { error } = await sb.from('room_layouts').upsert({ workspace_id: workspaceId, racks }, { onConflict: 'workspace_id' })
      if (!error) return
      if (error.code === '42501' || /row-level security/i.test(error.message)) throw new Error('Your role does not allow changing the rack layout.')
      if (error.code === '42P01' || error.code === 'PGRST205') throw new Error('The rack layout table is missing. Run migration 20261207000100_room_layout.sql in Supabase.')
      throw new Error(error.message)
    },
  }
}
