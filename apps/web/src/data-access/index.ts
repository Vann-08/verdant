import { localIdentity } from './local'
import type { IdentityRepo } from './types'

export * from './types'
export { browserState, importV1Into, LOCAL_WORKSPACE_ID } from './local'

/**
 * Cloud mode turns on when both public settings are present at build time
 * (apps/web/.env.local, see .env.example). Without them the app runs in
 * local mode exactly as v1 did. The Supabase client is loaded only in cloud
 * mode, so local builds stay small.
 */
export async function createIdentity(): Promise<IdentityRepo> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !key) return localIdentity
  const { supabaseIdentity } = await import('./supabase')
  return supabaseIdentity(url, key)
}
