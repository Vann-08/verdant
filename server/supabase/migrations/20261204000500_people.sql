-- Phase 4: managing people in an organization.
-- Finding an account by email needs auth.users, which clients cannot read, so
-- these two functions run as the owner and repeat every check themselves.
-- Granting and revoking roles afterwards uses role_grants directly, under the
-- row-level security policies from Phase 1 (can_grant_role).

-- Members of a workspace with their email, for people who manage members.
create function public.workspace_people(ws uuid)
returns table (user_id uuid, display_name text, email text, joined_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_perm(ws, 'users.manage') then
    raise exception 'Only people who manage members can see this list' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, u.email::text, m.joined_at
    from workspace_members m
    join profiles p on p.id = m.user_id
    join auth.users u on u.id = m.user_id
    where m.workspace_id = ws
    order by p.display_name;
end $$;

-- Adds someone who already has an account to an organization with one role.
-- Returns their user id. Personal workspaces stay personal.
create function public.add_member_by_email(
  ws uuid, member_email text, role_key text, scope text default 'workspace', fac uuid default null, room uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid; rid uuid;
begin
  if not public.has_perm(ws, 'users.manage') then
    raise exception 'Your role cannot add people here' using errcode = '42501';
  end if;
  if not exists (select 1 from workspaces where id = ws and kind = 'organization') then
    raise exception 'People can only be added to an organization';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(member_email));
  if uid is null then
    raise exception 'No VERDANT account uses this email. Ask them to sign up first, then add them.';
  end if;
  if uid = auth.uid() then
    raise exception 'You cannot change your own roles';
  end if;
  select id into rid from roles where key = role_key and (workspace_id is null or workspace_id = ws);
  if rid is null then
    raise exception 'Unknown role';
  end if;
  if not public.can_grant_role(ws, rid, uid) then
    raise exception 'Your role cannot grant this role' using errcode = '42501';
  end if;
  insert into workspace_members (workspace_id, user_id) values (ws, uid) on conflict do nothing;
  insert into role_grants (workspace_id, user_id, role_id, scope_type, facility_id, room_id, granted_by)
    values (ws, uid, rid, scope,
            case when scope = 'workspace' then null else fac end,
            case when scope = 'room' then room else null end,
            auth.uid())
    on conflict do nothing;
  return uid;
end $$;

revoke all on function public.workspace_people(uuid) from public, anon;
revoke all on function public.add_member_by_email(uuid, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.workspace_people(uuid) to authenticated;
grant execute on function public.add_member_by_email(uuid, text, text, text, uuid, uuid) to authenticated;
