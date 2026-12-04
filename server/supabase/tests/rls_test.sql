-- Row-level security tests. Run with tests/run-local.sh (local Postgres only).
-- Each check raises an exception on failure, so the run stops at the first bug.

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema if not exists t;
grant usage on schema t to authenticated;

create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

-- Runs a statement and passes only if Postgres refuses it.
create or replace function t.refused(stmt text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok - % (refused: %)', msg, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement was allowed)', msg;
end $$;

create or replace function t.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid::text, false)
$$;
grant execute on all functions in schema t to authenticated;

set client_min_messages = notice;

-- ------------------------------------------------------------- fixtures
-- Ana runs a commercial farm. Budi is her operator. Citra is a home grower.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.test',   '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000b', 'budi@example.test',  '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'citra@example.test', '{}');

-- 1. Sign-up creates a personal workspace with a hidden default place.
select t.ok((select count(*) from workspaces where kind = 'personal') = 3, 'each new user gets one personal workspace');
select t.ok((select display_name from profiles where id = '00000000-0000-0000-0000-00000000000a') = 'Ana', 'display name taken from sign-up');
select t.ok((select display_name from profiles where id = '00000000-0000-0000-0000-00000000000b') = 'budi', 'display name falls back to email');
select t.ok((
  select count(*) from role_grants g join roles r on r.id = g.role_id
  where r.key = 'individual_grower' and g.scope_type = 'workspace'
) = 3, 'each user is Individual Grower in their personal workspace');

-- From here on, act as signed-in users, never as the superuser.
set role authenticated;

-- 2. Tenant isolation between personal workspaces.
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) from workspaces) = 1, 'Citra sees only her own workspace');
select t.ok((select count(*) from facilities) = 1, 'Citra sees only her own facility');
select t.ok((select count(*) from profiles) = 1, 'Citra sees no other profiles');
select t.ok((select count(*) from audit_log) > 0, 'Citra can read her own audit log');

-- 3. Ana creates an organization and becomes its Owner / Manager.
select t.as_user('00000000-0000-0000-0000-00000000000a');
create temp table ctx as select public.create_organization('Kebun Hijau Farm') as org;
grant select on ctx to authenticated;
select t.ok((select count(*) from workspaces) = 2, 'Ana sees her personal workspace and the organization');
select t.ok(exists (select 1 from my_permissions((select org from ctx)) where permission = 'users.manage'), 'Ana holds users.manage in the organization');
select t.ok(not exists (select 1 from my_permissions((select org from ctx)) where permission = 'lighting.control'), 'Managers have no hardware control by default');

-- Ana builds two facilities, each with rooms.
insert into facilities (workspace_id, name) select org, 'Bekasi Plant' from ctx;
insert into facilities (workspace_id, name) select org, 'Bogor Plant' from ctx;
insert into growing_rooms (workspace_id, facility_id, name)
  select f.workspace_id, f.id, r.name from facilities f, (values ('Room 1'), ('Room 2')) r(name)
  where f.name = 'Bekasi Plant';
insert into growing_rooms (workspace_id, facility_id, name)
  select workspace_id, id, 'Room 1' from facilities where name = 'Bogor Plant';
insert into growing_zones (workspace_id, facility_id, room_id, name)
  select workspace_id, facility_id, id, 'Zone A' from growing_rooms where workspace_id = (select org from ctx);
insert into racks (workspace_id, facility_id, room_id, zone_id, name)
  select workspace_id, facility_id, room_id, id, 'Rack 1' from growing_zones where workspace_id = (select org from ctx);
insert into growing_levels (workspace_id, facility_id, room_id, zone_id, rack_id, level_no, capacity)
  select workspace_id, facility_id, room_id, zone_id, id, 1, 72 from racks;
select t.ok((select count(*) from growing_levels) = 3, 'Ana sees the levels in all 3 organization rooms');

-- Ana adds Budi and makes him Operator of Bekasi Room 1 only.
insert into workspace_members (workspace_id, user_id) select org, '00000000-0000-0000-0000-00000000000b' from ctx;
insert into role_grants (workspace_id, user_id, role_id, scope_type, facility_id, room_id, granted_by)
  select r.workspace_id, '00000000-0000-0000-0000-00000000000b', ro.id, 'room', r.facility_id, r.id, '00000000-0000-0000-0000-00000000000a'
  from growing_rooms r join facilities f on f.id = r.facility_id, roles ro
  where f.name = 'Bekasi Plant' and r.name = 'Room 1' and ro.key = 'operator' and ro.workspace_id is null;
select t.ok(true, 'Manager may grant the Operator role');

-- 4. No privilege escalation: nobody grants roles to themselves, not even a Manager.
select t.refused($$
  insert into role_grants (workspace_id, user_id, role_id, scope_type)
  select (select org from ctx), '00000000-0000-0000-0000-00000000000a', id, 'workspace' from roles where key = 'engineer'
$$, 'Manager cannot grant herself extra roles');

-- Nor can she put her organization's rooms under someone else's facility.
select t.refused($$
  insert into growing_rooms (workspace_id, facility_id, name)
  select (select org from ctx), f.id, 'Smuggled' from facilities f
  join workspaces w on w.id = f.workspace_id where w.kind = 'personal'
$$, 'Cannot attach a room to a facility in another workspace');

-- 5. Budi, scoped to one room, sees only that part of the organization.
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from facilities f join workspaces w on w.id = f.workspace_id where w.kind = 'organization') = 1, 'Budi sees only the facility his room is in');
select t.ok((select count(*) from growing_rooms r join workspaces w on w.id = r.workspace_id where w.kind = 'organization') = 1, 'Budi sees only his room');
select t.ok((select count(*) from growing_levels l join workspaces w on w.id = l.workspace_id where w.kind = 'organization') = 1, 'Budi sees only the levels in his room');
select t.ok((select count(*) from role_grants) = 2, 'Budi sees only his own grants');
select t.ok(not exists (select 1 from audit_log a join workspaces w on w.id = a.workspace_id where w.kind = 'organization'), 'Operator cannot read the organization audit log');
select t.ok((select count(*) from profiles) = 2, 'Budi sees Ana, a fellow member, and himself');

-- 6. Budi cannot change structure, people or the workspace.
select t.refused($$
  insert into facilities (workspace_id, name) select id, 'Rogue' from workspaces where kind = 'organization'
$$, 'Operator cannot create a facility');
with u as (update growing_rooms set name = 'Renamed' where workspace_id in (select id from workspaces where kind = 'organization') returning 1)
select t.ok((select count(*) from u) = 0, 'Operator cannot rename his room');
with u as (update workspaces set name = 'Mine now' where kind = 'organization' returning 1)
select t.ok((select count(*) from u) = 0, 'Operator cannot rename the organization');
select t.refused($$
  insert into role_grants (workspace_id, user_id, role_id, scope_type)
  select w.id, '00000000-0000-0000-0000-00000000000b', r.id, 'workspace'
  from workspaces w, roles r where w.kind = 'organization' and r.key = 'manager'
$$, 'Operator cannot promote himself to Manager');
select t.refused($$
  insert into audit_log (workspace_id, action, entity) select id, 'delete', 'facilities' from workspaces where kind = 'organization'
$$, 'Nobody can write the audit log directly');
with u as (update roles set name = 'Boss' where key = 'operator' returning 1)
select t.ok((select count(*) from u) = 0, 'Built-in roles stay unchanged');

-- 7. Citra still sees nothing of the organization.
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(not exists (select 1 from workspaces where kind = 'organization'), 'Outsiders cannot see the organization');
select t.ok(not exists (select 1 from my_permissions((select org from ctx))), 'Outsiders hold no permissions in the organization');

-- 8. Every structural change is in the audit log, with its actor.
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok((
  select count(*) from audit_log where workspace_id = (select org from ctx) and entity = 'growing_rooms' and action = 'insert'
    and actor_id = '00000000-0000-0000-0000-00000000000a'
) = 3, 'Room creation is audited with the actor');
select t.ok(exists (select 1 from audit_log where workspace_id = (select org from ctx) and entity = 'role_grants'), 'Role grants are audited');

-- 9. Budi leaves.
select t.as_user('00000000-0000-0000-0000-00000000000b');
delete from workspace_members where user_id = '00000000-0000-0000-0000-00000000000b' and workspace_id = (select org from ctx);
select t.ok(not exists (select 1 from workspaces where kind = 'organization'), 'After leaving, Budi no longer sees the organization');
select t.ok((select count(*) from role_grants) = 1, 'Leaving removed his organization grants');
delete from workspace_members where user_id = '00000000-0000-0000-0000-00000000000b';
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from workspaces where kind = 'personal') = 1, 'Nobody can leave their own personal workspace');

reset role;


-- 10. Phase 2: my_roles() reports only the caller's own roles.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok((select array_agg(role_key order by role_key) from my_roles((select org from ctx))) = array['manager'], 'Ana holds Manager in the organization');
select t.ok((select count(*) from my_roles((select org from ctx))) = 1, 'my_roles lists only the caller''s grants');
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok(not exists (select 1 from my_roles((select org from ctx))), 'Outsiders hold no roles in the organization');
select t.ok(public.is_platform_admin() = false, 'Ordinary users are not platform admins');
reset role;
