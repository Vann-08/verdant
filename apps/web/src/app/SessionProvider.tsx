import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { can as canFn, canAnywhere, type BuiltInRole, type Permission, type PermissionGrant, type Target } from '@verdant/domain/permissions'
import { EXPERIENCE_OF_ROLE, EXPERIENCES, type Experience } from './navigation'
import { createIdentity, importV1Into, type IdentityRepo, type SessionUser, type WorkspaceSummary } from '../data-access'

type Status = 'loading' | 'signed-out' | 'ready' | 'error'

interface SessionCtx {
  status: Status
  error: string | null
  identity: IdentityRepo | null
  user: SessionUser | null
  workspaces: WorkspaceSummary[]
  workspace: WorkspaceSummary | null
  grants: PermissionGrant[]
  roles: BuiltInRole[]
  /** Experiences this user may open in the current workspace, in menu order. */
  experiences: Experience[]
  /** True when the permission is held anywhere in the workspace (for showing menu items). */
  holds: (permission: Permission) => boolean
  /** UI hint only: hides controls the server would refuse anyway. */
  can: (permission: Permission, target?: Target) => boolean
  selectWorkspace: (id: string) => void
  refreshWorkspaces: () => Promise<void>
  /** True right after v1 browser data was copied into the personal workspace. */
  importedV1: boolean
}

const Ctx = createContext<SessionCtx | null>(null)
const LAST_WS = 'verdant.workspace'

export function SessionProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentity] = useState<IdentityRepo | null>(null)
  const [user, setUser] = useState<SessionUser | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [workspaceId, setWorkspaceId] = useState<string | null>(() => { try { return localStorage.getItem(LAST_WS) } catch { return null } })
  const [grants, setGrants] = useState<PermissionGrant[]>([])
  const [roles, setRoles] = useState<BuiltInRole[]>([])
  const [admin, setAdmin] = useState(false)
  const [importedV1, setImportedV1] = useState(false)

  // Pick the backend once, then follow sign-in and sign-out.
  useEffect(() => {
    let stop = () => {}
    let live = true
    createIdentity().then(async (id) => {
      if (!live) return
      setIdentity(id)
      stop = id.onUserChange((u) => { setUser(u); if (!u) setStatus('signed-out') })
      const u = await id.currentUser()
      setUser(u)
      if (!u) setStatus('signed-out')
    }).catch((e: Error) => { setError(e.message); setStatus('error') })
    return () => { live = false; stop() }
  }, [])

  const refreshWorkspaces = useCallback(async () => {
    if (!identity || !user) return
    const list = await identity.listWorkspaces()
    setWorkspaces(list)
    const personal = list.find((w) => w.kind === 'personal')
    if (personal && identity.mode === 'cloud' && importV1Into(personal.id)) setImportedV1(true)
    setWorkspaceId((cur) => (cur && list.some((w) => w.id === cur) ? cur : (personal ?? list[0])?.id ?? null))
  }, [identity, user])

  useEffect(() => {
    if (!user) return
    refreshWorkspaces().catch((e: Error) => { setError(e.message); setStatus('error') })
  }, [user, refreshWorkspaces])

  // Load what the user may do whenever the workspace changes.
  useEffect(() => {
    if (!identity || !user || !workspaceId || !workspaces.some((w) => w.id === workspaceId)) return
    let live = true
    try { localStorage.setItem(LAST_WS, workspaceId) } catch { /* ignore */ }
    Promise.all([identity.myPermissions(workspaceId), identity.myRoles(workspaceId), identity.isPlatformAdmin()])
      .then(([g, r, a]) => { if (live) { setGrants(g); setRoles(r); setAdmin(a); setStatus('ready') } })
      .catch((e: Error) => { if (live) { setError(e.message); setStatus('error') } })
    return () => { live = false }
  }, [identity, user, workspaceId, workspaces])

  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const experiences = useMemo(() => {
    const held = new Set<Experience>(roles.map((r) => EXPERIENCE_OF_ROLE[r]))
    if (admin) held.add('admin')
    return EXPERIENCES.map((e) => e.key).filter((k) => held.has(k))
  }, [roles, admin])
  const value = useMemo<SessionCtx>(() => ({
    status, error, identity, user, workspaces, workspace, grants, roles, experiences,
    holds: (p) => canAnywhere(grants, p),
    can: (p, target) => canFn(grants, p, target),
    selectWorkspace: (id) => { setStatus('loading'); setWorkspaceId(id) },
    refreshWorkspaces,
    importedV1,
  }), [status, error, identity, user, workspaces, workspace, grants, roles, experiences, refreshWorkspaces, importedV1])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSession outside SessionProvider')
  return c
}
