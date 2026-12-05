-- Review fixes: every workspace keeps its owner, and personal workspaces stay personal.
--
-- The owner is the person who created the workspace (workspaces.created_by).
--   * Nobody can remove the owner from the workspace, and the owner cannot
--     leave it (ownership transfer is not built yet). An organization can
--     therefore never be left without a member who can manage it.
--   * Nobody can revoke the owner's starting role: Owner / Manager across an
--     organization, Individual Grower across a personal workspace.
--   * Members can only be added to organizations. Before this, anyone holding
--     users.manage (every Individual Grower) could insert another account
--     into their personal workspace directly, skipping add_member_by_email.
--
-- Deleting an account in the Supabase dashboard still cascades as before:
-- these are row-level security policies, which cascades do not go through.

-- ------------------------------------------------------------ helpers
create function public.is_workspace_owner(ws uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspaces w where w.id = ws and w.created_by = uid)
$$;

-- True for the grant that makes the owner the owner.
create function public.is_owner_grant(ws uuid, uid uuid, role uuid, scope text) returns boolean
language sql stable security definer set search_path = public as $$
  select scope = 'workspace'
     and public.is_workspace_owner(ws, uid)
     and exists (select 1 from roles r where r.id = role and r.workspace_id is null and r.key in ('manager', 'individual_grower'))
$$;

revoke all on function public.is_workspace_owner(uuid, uuid) from public, anon;
revoke all on function public.is_owner_grant(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.is_workspace_owner(uuid, uuid) to authenticated;
grant execute on function public.is_owner_grant(uuid, uuid, uuid, text) to authenticated;

-- ------------------------------------------------------------ members
drop policy members_insert on public.workspace_members;
create policy members_insert on public.workspace_members for insert to authenticated with check (
  public.has_perm(workspace_id, 'users.manage')
  and exists (select 1 from public.workspaces w where w.id = workspace_id and w.kind = 'organization')
);

drop policy members_delete on public.workspace_members;
create policy members_delete on public.workspace_members for delete to authenticated using (
  not public.is_workspace_owner(workspace_id, user_id)
  and (public.has_perm(workspace_id, 'users.manage') or user_id = auth.uid())
);

-- ------------------------------------------------------------ grants
drop policy grants_delete on public.role_grants;
create policy grants_delete on public.role_grants for delete to authenticated using (
  public.can_grant_role(workspace_id, role_id, user_id)
  and not public.is_owner_grant(workspace_id, user_id, role_id, scope_type)
);

-- ------------------------------------------------------------ people list
-- Same as Phase 4, plus whether each person is the owner, so the app can
-- hide the actions the policies above refuse.
drop function public.workspace_people(uuid);
create function public.workspace_people(ws uuid)
returns table (user_id uuid, display_name text, email text, joined_at timestamptz, is_owner boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm(ws, 'users.manage') then
    raise exception 'Only people who manage members can see this list' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, u.email::text, m.joined_at, (w.created_by = m.user_id)
    from workspace_members m
    join workspaces w on w.id = m.workspace_id
    join profiles p on p.id = m.user_id
    join auth.users u on u.id = m.user_id
    where m.workspace_id = ws
    order by (w.created_by = m.user_id) desc, p.display_name;
end $$;
revoke all on function public.workspace_people(uuid) from public, anon;
grant execute on function public.workspace_people(uuid) to authenticated;
