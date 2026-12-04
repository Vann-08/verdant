-- VERDANT Phase 1: permissions, roles, role grants, row-level security,
-- audit logging and personal workspace creation on sign-up.
--
-- The browser may hide buttons using the same permission keys, but THIS file
-- is the security boundary: every read and write is checked here.

-- ------------------------------------------------------------ permissions
create table public.permissions (
  key         text primary key check (key ~ '^[a-z_]+(\.[a-z_]+)+$'),
  description text not null
);

insert into public.permissions (key, description) values
  ('workspace.manage',      'Rename the workspace and change its settings'),
  ('facility.read',         'See facilities, rooms, zones, racks and levels'),
  ('facility.manage',       'Create, change and remove facilities, rooms, zones, racks and levels'),
  ('plant.read',            'See plants and growing cycles'),
  ('plant.create',          'Add plants'),
  ('plant.update',          'Change plants'),
  ('preset.manage',         'Manage the workspace''s own plant presets'),
  ('growing_cycle.create',  'Start growing cycles'),
  ('growing_cycle.update',  'Change or end growing cycles'),
  ('activity.log',          'Log activities and observations'),
  ('task.complete',         'Complete tasks'),
  ('task.assign',           'Create and assign tasks to people'),
  ('harvest.record',        'Record harvests'),
  ('sensor.read',           'See sensor readings'),
  ('sensor.calibrate',      'Calibrate sensors'),
  ('lighting.read',         'See lighting state and schedules'),
  ('lighting.control',      'Switch lights and run lighting profiles'),
  ('lighting.configure',    'Change lighting limits, fixtures and spectrum'),
  ('irrigation.control',    'Run or pause irrigation'),
  ('irrigation.configure',  'Change irrigation limits and schedules'),
  ('device.read',           'See devices'),
  ('device.configure',      'Register and configure devices'),
  ('automation.manage',     'Create and change automation rules'),
  ('analytics.read',        'See analytics'),
  ('report.export',         'Export reports'),
  ('users.manage',          'Add and remove members, grant roles'),
  ('roles.manage',          'Define custom roles'),
  ('audit.read',            'Read the audit log');

-- ------------------------------------------------------------------ roles
-- Built-in roles have workspace_id = null and cannot be changed by tenants.
-- Organizations may add custom roles (workspace_id set) later.
create table public.roles (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  key          text not null check (key ~ '^[a-z_]+$'),
  name         text not null,
  built_in     boolean generated always as (workspace_id is null) stored
);
create unique index roles_builtin_key on public.roles (key) where workspace_id is null;
create unique index roles_ws_key on public.roles (workspace_id, key) where workspace_id is not null;

create table public.role_permissions (
  role_id    uuid not null references public.roles (id) on delete cascade,
  permission text not null references public.permissions (key),
  primary key (role_id, permission)
);

insert into public.roles (key, name) values
  ('individual_grower', 'Individual Grower'),
  ('operator',          'Grower / Operator'),
  ('manager',           'Owner / Manager'),
  ('engineer',          'Engineer');

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
join (values
  -- Individual Grower: everything in their own workspace except free-form automation and custom roles.
  ('individual_grower', 'workspace.manage'), ('individual_grower', 'facility.read'), ('individual_grower', 'facility.manage'),
  ('individual_grower', 'plant.read'), ('individual_grower', 'plant.create'), ('individual_grower', 'plant.update'),
  ('individual_grower', 'preset.manage'), ('individual_grower', 'growing_cycle.create'), ('individual_grower', 'growing_cycle.update'),
  ('individual_grower', 'activity.log'), ('individual_grower', 'task.complete'), ('individual_grower', 'task.assign'),
  ('individual_grower', 'harvest.record'), ('individual_grower', 'sensor.read'), ('individual_grower', 'sensor.calibrate'),
  ('individual_grower', 'lighting.read'), ('individual_grower', 'lighting.control'), ('individual_grower', 'lighting.configure'),
  ('individual_grower', 'irrigation.control'), ('individual_grower', 'irrigation.configure'),
  ('individual_grower', 'device.read'), ('individual_grower', 'device.configure'),
  ('individual_grower', 'analytics.read'), ('individual_grower', 'report.export'),
  ('individual_grower', 'users.manage'), ('individual_grower', 'audit.read'),
  -- Operator: daily operations, hardware control but not configuration.
  ('operator', 'facility.read'), ('operator', 'plant.read'), ('operator', 'plant.create'), ('operator', 'plant.update'),
  ('operator', 'growing_cycle.create'), ('operator', 'growing_cycle.update'), ('operator', 'activity.log'),
  ('operator', 'task.complete'), ('operator', 'harvest.record'), ('operator', 'sensor.read'),
  ('operator', 'lighting.read'), ('operator', 'lighting.control'), ('operator', 'irrigation.control'),
  ('operator', 'device.read'), ('operator', 'analytics.read'),
  -- Manager: business, facilities and people; no hardware control by default.
  ('manager', 'workspace.manage'), ('manager', 'facility.read'), ('manager', 'facility.manage'),
  ('manager', 'plant.read'), ('manager', 'plant.create'), ('manager', 'plant.update'), ('manager', 'preset.manage'),
  ('manager', 'growing_cycle.create'), ('manager', 'growing_cycle.update'), ('manager', 'activity.log'),
  ('manager', 'task.complete'), ('manager', 'task.assign'), ('manager', 'harvest.record'),
  ('manager', 'sensor.read'), ('manager', 'lighting.read'), ('manager', 'device.read'),
  ('manager', 'analytics.read'), ('manager', 'report.export'), ('manager', 'users.manage'),
  ('manager', 'roles.manage'), ('manager', 'audit.read'),
  -- Engineer: sensors, devices, lighting and irrigation configuration, automation.
  ('engineer', 'facility.read'), ('engineer', 'plant.read'), ('engineer', 'activity.log'), ('engineer', 'task.complete'),
  ('engineer', 'sensor.read'), ('engineer', 'sensor.calibrate'), ('engineer', 'lighting.read'),
  ('engineer', 'lighting.control'), ('engineer', 'lighting.configure'), ('engineer', 'irrigation.control'),
  ('engineer', 'irrigation.configure'), ('engineer', 'device.read'), ('engineer', 'device.configure'),
  ('engineer', 'automation.manage'), ('engineer', 'analytics.read'), ('engineer', 'audit.read')
) as p(role_key, permission) on p.role_key = r.key and r.workspace_id is null;

-- ------------------------------------------------------------ role grants
-- A grant gives one member one role, across the whole workspace or narrowed
-- to one facility or one room.
create table public.role_grants (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id      uuid not null,
  role_id      uuid not null references public.roles (id) on delete cascade,
  scope_type   text not null check (scope_type in ('workspace', 'facility', 'room')),
  facility_id  uuid,
  room_id      uuid,
  granted_by   uuid references auth.users (id),
  granted_at   timestamptz not null default now(),
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade,
  foreign key (facility_id, workspace_id) references public.facilities (id, workspace_id) on delete cascade,
  foreign key (room_id, facility_id, workspace_id) references public.growing_rooms (id, facility_id, workspace_id) on delete cascade,
  check (
    (scope_type = 'workspace' and facility_id is null and room_id is null) or
    (scope_type = 'facility'  and facility_id is not null and room_id is null) or
    (scope_type = 'room'      and facility_id is not null and room_id is not null)
  )
);
create unique index role_grants_unique on public.role_grants
  (workspace_id, user_id, role_id, scope_type, coalesce(facility_id, '00000000-0000-0000-0000-000000000000'), coalesce(room_id, '00000000-0000-0000-0000-000000000000'));
create index role_grants_user on public.role_grants (user_id, workspace_id);

-- A custom role may only be granted inside the workspace that owns it.
create function public.check_grant_role_workspace() returns trigger
language plpgsql as $$
declare role_ws uuid;
begin
  select workspace_id into role_ws from public.roles where id = new.role_id;
  if role_ws is not null and role_ws <> new.workspace_id then
    raise exception 'role % belongs to another workspace', new.role_id;
  end if;
  return new;
end $$;
create trigger role_grants_role_workspace before insert or update on public.role_grants
  for each row execute function public.check_grant_role_workspace();

-- ----------------------------------------------------- permission helpers
-- All helpers read auth.uid() themselves, so a caller cannot ask on behalf of
-- someone else. SECURITY DEFINER lets them read grants without tripping the
-- grants table's own policies (no recursion).

create function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid())
$$;

-- True when the current user holds `perm` in workspace `ws` at a scope that
-- covers the target. Pass the target's facility and room (null when the
-- target sits above that level). Workspace grants cover everything; facility
-- grants cover that facility and everything in it; room grants cover that
-- room and everything in it.
create function public.has_perm(ws uuid, perm text, fac uuid default null, room uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from role_grants g
    join role_permissions rp on rp.role_id = g.role_id and rp.permission = perm
    where g.user_id = auth.uid()
      and g.workspace_id = ws
      and (
        g.scope_type = 'workspace'
        or (g.scope_type = 'facility' and fac is not null and g.facility_id = fac)
        or (g.scope_type = 'room' and room is not null and g.room_id = room)
      )
  )
$$;

-- A facility row is visible to anyone who may read anything inside it,
-- so someone granted one room still sees the facility that room is in.
create function public.can_see_facility(ws uuid, fac uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_perm(ws, 'facility.read', fac, null) or exists (
    select 1
    from role_grants g
    join role_permissions rp on rp.role_id = g.role_id and rp.permission = 'facility.read'
    where g.user_id = auth.uid() and g.workspace_id = ws and g.scope_type = 'room' and g.facility_id = fac
  )
$$;

-- Prevents privilege escalation. A member with users.manage may grant roles to
-- OTHER members, never to themselves, and only someone who holds
-- roles.manage may hand out a role that itself carries roles.manage.
-- (Managers can therefore make someone an Operator or Engineer without
-- holding hardware permissions themselves; every grant is audited.)
create function public.can_grant_role(ws uuid, role uuid, grantee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_perm(ws, 'users.manage')
     and grantee is distinct from auth.uid()
     and (
       public.has_perm(ws, 'roles.manage')
       or not exists (select 1 from role_permissions rp where rp.role_id = role and rp.permission = 'roles.manage')
     )
$$;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;

-- ---------------------------------------------------------------- audit log
-- Insert-only. Written by triggers running as the table owner; no client
-- policy allows insert, update or delete.
create table public.audit_log (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null,
  actor_id     uuid,
  action       text not null check (action in ('insert', 'update', 'delete')),
  entity       text not null,
  entity_id    uuid,
  before       jsonb,
  after        jsonb,
  at           timestamptz not null default now()
);
create index audit_log_ws_at on public.audit_log (workspace_id, at desc);

create function public.write_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into audit_log (workspace_id, actor_id, action, entity, entity_id, before, after)
  values (
    (r ->> 'workspace_id')::uuid,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce((r ->> 'id')::uuid, (r ->> 'user_id')::uuid),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['facilities', 'growing_rooms', 'growing_zones', 'racks', 'growing_levels', 'workspace_members', 'role_grants'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.write_audit()', t || '_audit', t);
  end loop;
end $$;

-- ------------------------------------------------------- row-level security
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.platform_admins   enable row level security;
alter table public.facilities        enable row level security;
alter table public.growing_rooms     enable row level security;
alter table public.growing_zones     enable row level security;
alter table public.racks             enable row level security;
alter table public.growing_levels    enable row level security;
alter table public.permissions       enable row level security;
alter table public.roles             enable row level security;
alter table public.role_permissions  enable row level security;
alter table public.role_grants       enable row level security;
alter table public.audit_log         enable row level security;

-- profiles: yourself, and people you share a workspace with.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.workspace_members a join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- workspaces: members read; workspace.manage renames. Creation goes through
-- create_organization() below; personal workspaces are made on sign-up.
create policy workspaces_select on public.workspaces for select to authenticated using (public.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.has_perm(id, 'workspace.manage')) with check (public.has_perm(id, 'workspace.manage'));

-- members: see fellow members; users.manage adds or removes; anyone may leave
-- an organization, but nobody leaves or is removed from their own personal workspace.
create policy members_select on public.workspace_members for select to authenticated using (public.is_member(workspace_id));
create policy members_insert on public.workspace_members for insert to authenticated
  with check (public.has_perm(workspace_id, 'users.manage'));
create policy members_delete on public.workspace_members for delete to authenticated using (
  -- the owner of a personal workspace can never be removed from it
  not exists (select 1 from public.workspaces w where w.id = workspace_id and w.kind = 'personal' and w.created_by = user_id)
  and (public.has_perm(workspace_id, 'users.manage') or user_id = auth.uid())
);

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());

-- the hierarchy
create policy facilities_select on public.facilities for select to authenticated using (public.can_see_facility(workspace_id, id));
create policy facilities_insert on public.facilities for insert to authenticated with check (public.has_perm(workspace_id, 'facility.manage'));
create policy facilities_update on public.facilities for update to authenticated
  using (public.has_perm(workspace_id, 'facility.manage', id)) with check (public.has_perm(workspace_id, 'facility.manage', id));
create policy facilities_delete on public.facilities for delete to authenticated using (public.has_perm(workspace_id, 'facility.manage'));

create policy rooms_select on public.growing_rooms for select to authenticated using (public.has_perm(workspace_id, 'facility.read', facility_id, id));
create policy rooms_insert on public.growing_rooms for insert to authenticated with check (public.has_perm(workspace_id, 'facility.manage', facility_id));
create policy rooms_update on public.growing_rooms for update to authenticated
  using (public.has_perm(workspace_id, 'facility.manage', facility_id, id)) with check (public.has_perm(workspace_id, 'facility.manage', facility_id, id));
create policy rooms_delete on public.growing_rooms for delete to authenticated using (public.has_perm(workspace_id, 'facility.manage', facility_id));

create policy zones_select on public.growing_zones for select to authenticated using (public.has_perm(workspace_id, 'facility.read', facility_id, room_id));
create policy zones_write on public.growing_zones for all to authenticated
  using (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id)) with check (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id));

create policy racks_select on public.racks for select to authenticated using (public.has_perm(workspace_id, 'facility.read', facility_id, room_id));
create policy racks_write on public.racks for all to authenticated
  using (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id)) with check (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id));

create policy levels_select on public.growing_levels for select to authenticated using (public.has_perm(workspace_id, 'facility.read', facility_id, room_id));
create policy levels_write on public.growing_levels for all to authenticated
  using (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id)) with check (public.has_perm(workspace_id, 'facility.manage', facility_id, room_id));

-- permissions and roles: the catalogue is readable; custom roles are managed
-- with roles.manage; built-in roles are never writable.
create policy permissions_select on public.permissions for select to authenticated using (true);

create policy roles_select on public.roles for select to authenticated using (workspace_id is null or public.is_member(workspace_id));
create policy roles_write on public.roles for all to authenticated
  using (workspace_id is not null and public.has_perm(workspace_id, 'roles.manage'))
  with check (workspace_id is not null and public.has_perm(workspace_id, 'roles.manage'));

create policy role_permissions_select on public.role_permissions for select to authenticated using (
  exists (select 1 from public.roles r where r.id = role_id and (r.workspace_id is null or public.is_member(r.workspace_id)))
);
-- A custom role may only receive permissions its editor holds (no escalation).
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (exists (select 1 from public.roles r where r.id = role_id and r.workspace_id is not null and public.has_perm(r.workspace_id, 'roles.manage')))
  with check (exists (
    select 1 from public.roles r where r.id = role_id and r.workspace_id is not null
      and public.has_perm(r.workspace_id, 'roles.manage') and public.has_perm(r.workspace_id, permission)
  ));

-- grants: you see your own; users.manage sees all in the workspace and may
-- grant or revoke roles for others (see can_grant_role).
create policy grants_select on public.role_grants for select to authenticated
  using (user_id = auth.uid() or public.has_perm(workspace_id, 'users.manage'));
create policy grants_insert on public.role_grants for insert to authenticated
  with check (public.can_grant_role(workspace_id, role_id, user_id));
create policy grants_delete on public.role_grants for delete to authenticated
  using (public.can_grant_role(workspace_id, role_id, user_id));

create policy audit_select on public.audit_log for select to authenticated
  using (public.has_perm(workspace_id, 'audit.read'));

-- --------------------------------------------------------- table privileges
revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on
  public.facilities, public.growing_rooms, public.growing_zones, public.racks, public.growing_levels,
  public.workspace_members, public.role_grants, public.roles, public.role_permissions
  to authenticated;
grant update (name) on public.workspaces to authenticated;
grant update (display_name, language) on public.profiles to authenticated;

-- ------------------------------------------------------------------- RPCs
-- Creates an organization and makes the caller its Owner / Manager.
create function public.create_organization(org_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ws uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into workspaces (kind, name, created_by) values ('organization', org_name, uid) returning id into ws;
  insert into workspace_members (workspace_id, user_id) values (ws, uid);
  insert into role_grants (workspace_id, user_id, role_id, scope_type, granted_by)
    select ws, uid, id, 'workspace', uid from roles where key = 'manager' and workspace_id is null;
  return ws;
end $$;
revoke all on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;

-- Everything the current user may do in a workspace, for the app to shape
-- menus. Display only; the policies above remain the real check.
create function public.my_permissions(ws uuid)
returns table (permission text, scope_type text, facility_id uuid, room_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct rp.permission, g.scope_type, g.facility_id, g.room_id
  from role_grants g join role_permissions rp on rp.role_id = g.role_id
  where g.user_id = auth.uid() and g.workspace_id = ws
$$;
revoke all on function public.my_permissions(uuid) from public, anon;
grant execute on function public.my_permissions(uuid) to authenticated;

-- ------------------------------------------- personal workspace on sign-up
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare ws uuid; fac uuid; room uuid; display text;
begin
  display := coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, ''), '@', 1));
  insert into profiles (id, display_name) values (new.id, display);
  insert into workspaces (kind, name, created_by) values ('personal', 'My Garden', new.id) returning id into ws;
  insert into workspace_members (workspace_id, user_id) values (ws, new.id);
  insert into role_grants (workspace_id, user_id, role_id, scope_type, granted_by)
    select ws, new.id, id, 'workspace', new.id from roles where key = 'individual_grower' and workspace_id is null;
  -- A hidden default place, so a home grower never has to think about facilities.
  insert into facilities (workspace_id, name) values (ws, 'Home') returning id into fac;
  insert into growing_rooms (workspace_id, facility_id, name) values (ws, fac, 'Indoor') returning id into room;
  insert into growing_zones (workspace_id, facility_id, room_id, name) values (ws, fac, room, 'Main');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.write_audit() from public, anon, authenticated;
