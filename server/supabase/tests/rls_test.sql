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

-- 11. Phase 3: growing cycles, care tasks, plant health and harvests.
set role authenticated;
-- Citra, a home grower, starts a cycle in her personal Main zone.
select t.as_user('00000000-0000-0000-0000-00000000000c');
insert into growing_cycles (workspace_id, facility_id, room_id, zone_id, preset_id, preset_name, plant_count, planting_date, created_by)
  select workspace_id, facility_id, room_id, id, 'basil', 'Basil', 6, current_date - 10, '00000000-0000-0000-0000-00000000000a' from growing_zones;
select t.ok((select created_by from growing_cycles) = '00000000-0000-0000-0000-00000000000c', 'The creator is the signed-in user, whatever the client sends');
insert into care_tasks (workspace_id, facility_id, room_id, cycle_id, task_key, due_on, done_at)
  select workspace_id, facility_id, room_id, id, 'water:' || to_char(current_date, 'YYYY-MM-DD'), current_date, now() from growing_cycles;
select t.ok((select done_by from care_tasks) = '00000000-0000-0000-0000-00000000000c', 'Completing a reminder records who did it');
select t.refused($$
  insert into care_tasks (workspace_id, facility_id, room_id, cycle_id, task_key, due_on, done_at)
  select workspace_id, facility_id, room_id, id, 'water:' || to_char(current_date, 'YYYY-MM-DD'), current_date, now() from growing_cycles
$$, 'A reminder is completed only once');
insert into plant_health (workspace_id, facility_id, room_id, cycle_id, observed_on, condition, symptoms, ph)
  select workspace_id, facility_id, room_id, id, current_date, 'fair', '{yellowing}', 6.4 from growing_cycles;
insert into harvests (workspace_id, facility_id, room_id, cycle_id, harvested_on, weight_g)
  select workspace_id, facility_id, room_id, id, current_date, 180 from growing_cycles;
select t.refused($$ update growing_cycles set zone_id = gen_random_uuid() $$, 'A cycle cannot be moved to another zone');
select t.refused($$ update harvests set weight_g = 9999 $$, 'Harvest records cannot be edited');

-- Ana sets up a cycle in each of the two Bekasi rooms and re-adds Budi to Room 1.
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(not exists (select 1 from growing_cycles), 'Ana cannot see Citra''s cycles');
select t.ok(not exists (select 1 from plant_health) and not exists (select 1 from harvests) and not exists (select 1 from care_tasks), 'Ana cannot see Citra''s care, health or harvest records');
insert into growing_cycles (workspace_id, facility_id, room_id, zone_id, preset_id, preset_name, plant_count, planting_date)
  select z.workspace_id, z.facility_id, z.room_id, z.id, 'lettuce', 'Lettuce', 480, current_date - 20
  from growing_zones z join growing_rooms r on r.id = z.room_id join facilities f on f.id = z.facility_id
  where f.name = 'Bekasi Plant';
insert into workspace_members (workspace_id, user_id) select org, '00000000-0000-0000-0000-00000000000b' from ctx;
insert into role_grants (workspace_id, user_id, role_id, scope_type, facility_id, room_id, granted_by)
  select r.workspace_id, '00000000-0000-0000-0000-00000000000b', ro.id, 'room', r.facility_id, r.id, '00000000-0000-0000-0000-00000000000a'
  from growing_rooms r join facilities f on f.id = r.facility_id, roles ro
  where f.name = 'Bekasi Plant' and r.name = 'Room 1' and ro.key = 'operator' and ro.workspace_id is null;
create temp table room2 as select c.id, c.workspace_id, c.facility_id, c.room_id from growing_cycles c join growing_rooms r on r.id = c.room_id where r.name = 'Room 2';
grant select on room2 to authenticated;

-- Budi, Operator of Room 1, works only in Room 1.
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization') = 1, 'Budi sees only the cycle in his room');
insert into harvests (workspace_id, facility_id, room_id, cycle_id, harvested_on, weight_g, grade)
  select c.workspace_id, c.facility_id, c.room_id, c.id, current_date, 12500, 'premium'
  from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization';
select t.ok(true, 'Operator records a harvest in his room');
select t.refused($$
  insert into harvests (workspace_id, facility_id, room_id, cycle_id, harvested_on, weight_g)
  select workspace_id, facility_id, room_id, id, current_date, 100 from room2
$$, 'Operator cannot record a harvest in a room he is not assigned to');
select t.refused($$
  insert into care_tasks (workspace_id, facility_id, room_id, cycle_id, task_key, title, due_on)
  select c.workspace_id, c.facility_id, c.room_id, c.id, 'custom', 'Clean the trays', current_date
  from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization'
$$, 'Operators cannot create tasks (task.assign)');
insert into care_tasks (workspace_id, facility_id, room_id, cycle_id, task_key, due_on, done_at)
  select c.workspace_id, c.facility_id, c.room_id, c.id, 'check:' || to_char(current_date, 'YYYY-MM-DD'), current_date, now()
  from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization';
select t.ok(true, 'Operators can complete reminders in their room');
select t.refused($$
  insert into care_tasks (workspace_id, facility_id, room_id, cycle_id, task_key, due_on)
  select c.workspace_id, c.facility_id, c.room_id, c.id, 'feed:2026-01-01', current_date
  from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization'
$$, 'A generated reminder can only be stored as done');

-- Ana, the Manager, sees all of it, with actors in the audit log.
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from room2) = 1, 'Fixture: one cycle in Bekasi Room 2');
select t.ok((select sum(weight_g) from harvests) = 12500, 'Manager sees the harvest Budi recorded');
select t.ok((select recorded_by from harvests) = '00000000-0000-0000-0000-00000000000b', 'The harvest is attributed to Budi');
select t.ok(exists (select 1 from audit_log where entity = 'harvests' and actor_id = '00000000-0000-0000-0000-00000000000b'), 'Harvests are audited with the actor');
reset role;

-- 12. Phase 4: adding people by email.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.refused($$ select * from workspace_people((select org from ctx)) $$, 'Operators cannot list members with emails');
select t.refused($$ select add_member_by_email((select org from ctx), 'citra@example.test', 'operator') $$, 'Operators cannot add people');
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from workspace_people((select org from ctx))) = 2, 'Manager lists both members');
select t.ok(exists (select 1 from workspace_people((select org from ctx)) where email = 'budi@example.test'), 'Manager sees member emails');
select t.refused($$ select add_member_by_email((select org from ctx), 'nobody@example.test', 'operator') $$, 'Unknown emails are refused');
select t.refused($$ select add_member_by_email((select org from ctx), 'ANA@example.test', 'engineer') $$, 'Nobody adds roles to themselves by email');
select t.refused($$ select add_member_by_email((select id from workspaces where kind = 'personal'), 'citra@example.test', 'operator') $$, 'Personal workspaces stay personal');
select add_member_by_email((select org from ctx), ' Citra@Example.test ', 'engineer', 'facility', (select id from facilities where name = 'Bogor Plant'));
select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok((select array_agg(role_key) from my_roles((select org from ctx))) = array['engineer'], 'Citra joined as Engineer');
select t.ok((select count(*) from growing_rooms r join workspaces w on w.id = r.workspace_id where w.kind = 'organization') = 1, 'Citra sees only the Bogor room');
select t.ok(not exists (select 1 from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization'), 'Engineers do not see Bekasi cycles');
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(exists (select 1 from audit_log where entity = 'role_grants' and after ->> 'user_id' = '00000000-0000-0000-0000-00000000000c' and actor_id = '00000000-0000-0000-0000-00000000000a'), 'Adding by email is audited with the manager as actor');
reset role;

-- 13. Phase 5: devices, safety limits, calibrations and automation rules.
set role authenticated;
-- Citra is Engineer of the Bogor facility (added in section 12).
select t.as_user('00000000-0000-0000-0000-00000000000c');
create temp table bogor as select r.id as room_id, r.facility_id, r.workspace_id from growing_rooms r join facilities f on f.id = r.facility_id where f.name = 'Bogor Plant';
insert into devices (workspace_id, facility_id, room_id, kind, name, hardware_id, metrics)
  select workspace_id, facility_id, room_id, 'sensor_node', 'Climate node 1', 'AA:BB:CC:00:00:01', '{airTemp,humidity}' from bogor;
insert into devices (workspace_id, facility_id, room_id, kind, name, limits)
  select workspace_id, facility_id, room_id, 'pump', 'Main pump', '{"max_run_seconds": 120, "min_interval_minutes": 20}' from bogor;
insert into devices (workspace_id, facility_id, room_id, kind, name, limits)
  select workspace_id, facility_id, room_id, 'light_driver', 'Rack 1 LEDs', '{"max_ppfd": 400}' from bogor;
select t.ok((select count(*) from devices) = 3, 'Engineer registers devices in her facility');
select t.refused($$ insert into devices (workspace_id, facility_id, room_id, kind, name, limits)
  select workspace_id, facility_id, room_id, 'pump', 'Bad pump', '{"max_run_seconds": 99999}' from bogor $$, 'Out-of-range limits are refused');
select t.refused($$ insert into devices (workspace_id, facility_id, room_id, kind, name, limits)
  select workspace_id, facility_id, room_id, 'fan', 'Bad fan', '{"max_ppfd": 100}' from bogor $$, 'Limits that do not fit the device kind are refused');
select t.refused($$ insert into devices (workspace_id, facility_id, room_id, kind, name, hardware_id)
  select workspace_id, facility_id, room_id, 'gateway', 'Dup', 'aa:bb:cc:00:00:01' from bogor $$, 'A hardware id is registered once per workspace');
select t.refused($$ insert into devices (workspace_id, facility_id, room_id, kind, name)
  select workspace_id, facility_id, room_id, 'fan', 'Sneaky fan' from room2 $$, 'Engineer cannot register devices outside her facility');

insert into sensor_calibrations (workspace_id, facility_id, room_id, device_id, metric, reference_value, device_value)
  select workspace_id, facility_id, room_id, id, 'airTemp', 23.4, 22.9 from devices where name = 'Climate node 1';
select t.ok((select "offset" from sensor_calibrations) = 0.5, 'Calibration offset is reference minus device reading');
select t.refused($$ insert into sensor_calibrations (workspace_id, facility_id, room_id, device_id, metric, reference_value, device_value)
  select workspace_id, facility_id, room_id, id, 'co2', 800, 760 from devices where name = 'Climate node 1' $$, 'Cannot calibrate a metric the device does not measure');
select t.refused($$ update sensor_calibrations set reference_value = 30 $$, 'Calibrations cannot be edited');

insert into automation_rules (workspace_id, facility_id, room_id, name, metric, op, threshold, action, device_id, action_value, cooldown_minutes)
  select workspace_id, facility_id, room_id, 'Dry substrate', 'substrateMoisture', 'below', 55, 'pump_run', (select id from devices where name = 'Main pump'), 60, 30 from bogor;
select t.ok((select count(*) from automation_rules) = 1, 'A rule within the pump''s limits is saved');
select t.refused($$ insert into automation_rules (workspace_id, facility_id, room_id, name, metric, op, threshold, action, device_id, action_value)
  select workspace_id, facility_id, room_id, 'Flood', 'substrateMoisture', 'below', 55, 'pump_run', (select id from devices where name = 'Main pump'), 600 from bogor $$, 'A pump run longer than its limit is refused');
select t.refused($$ insert into automation_rules (workspace_id, facility_id, room_id, name, metric, op, threshold, action, device_id, action_value)
  select workspace_id, facility_id, room_id, 'Blind', 'airTemp', 'above', 30, 'lights_dim', (select id from devices where name = 'Rack 1 LEDs'), 900 from bogor $$, 'Dimming above the driver''s maximum is refused');
select t.refused($$ insert into automation_rules (workspace_id, facility_id, room_id, name, metric, op, threshold, action, device_id, action_value)
  select workspace_id, facility_id, room_id, 'Wrong kind', 'airTemp', 'above', 30, 'pump_run', (select id from devices where name = 'Rack 1 LEDs'), 10 from bogor $$, 'A pump action on a light driver is refused');
select t.refused($$ update devices set limits = '{"max_run_seconds": 30}' where name = 'Main pump' $$, 'Tightening a limit below an existing rule is refused');
update automation_rules set enabled = true;
select t.ok((select enabled from automation_rules), 'The rule can be switched on');
update devices set status = 'retired' where name = 'Main pump';
select t.ok((select enabled from automation_rules) = false, 'Retiring a device disables its rules');
select t.refused($$ update automation_rules set enabled = true $$, 'A rule on a retired device cannot be switched back on');
select t.refused($$ delete from devices $$, 'Devices are retired, not deleted');

-- Budi, Operator in Bekasi Room 1, sees none of it and cannot add rules there either.
select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok(not exists (select 1 from devices) and not exists (select 1 from automation_rules), 'Operator sees no devices or rules outside his room');
select t.ok((select count(*) from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization') = 1, 'Fixture: Budi still sees his room''s cycle');
select t.refused($$ insert into automation_rules (workspace_id, facility_id, room_id, name, metric, op, threshold, action)
  select c.workspace_id, c.facility_id, c.room_id, 'Mine', 'airTemp', 'above', 30, 'notify' from growing_cycles c join workspaces w on w.id = c.workspace_id where w.kind = 'organization' $$, 'Operators cannot create automation rules');
select t.as_user('00000000-0000-0000-0000-00000000000a');
select t.ok(exists (select 1 from audit_log where entity = 'automation_rules' and actor_id = '00000000-0000-0000-0000-00000000000c'), 'Rule changes are audited with the engineer as actor');
reset role;

-- 13. Review fixes: the owner stays, and personal workspaces stay personal.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
select add_member_by_email((select org from ctx), 'citra@example.test', 'manager');
select t.ok((select is_owner from workspace_people((select org from ctx)) where user_id = '00000000-0000-0000-0000-00000000000a'), 'The people list marks Ana as owner');
select t.ok(not (select is_owner from workspace_people((select org from ctx)) where user_id = '00000000-0000-0000-0000-00000000000c'), 'Other managers are not owners');

-- Citra, a second manager, cannot push Ana out.
select t.as_user('00000000-0000-0000-0000-00000000000c');
with d as (delete from role_grants g using roles r where r.id = g.role_id and r.key = 'manager'
  and g.workspace_id = (select org from ctx) and g.user_id = '00000000-0000-0000-0000-00000000000a' returning 1)
select t.ok((select count(*) from d) = 0, 'A manager cannot revoke the owner''s Manager role');
with d as (delete from workspace_members where workspace_id = (select org from ctx) and user_id = '00000000-0000-0000-0000-00000000000a' returning 1)
select t.ok((select count(*) from d) = 0, 'A manager cannot remove the owner');

-- Ana cannot walk away and leave the organization without its owner.
select t.as_user('00000000-0000-0000-0000-00000000000a');
with d as (delete from workspace_members where workspace_id = (select org from ctx) and user_id = '00000000-0000-0000-0000-00000000000a' returning 1)
select t.ok((select count(*) from d) = 0, 'The owner cannot leave the organization');
select t.ok(exists (select 1 from my_roles((select org from ctx)) where role_key = 'manager'), 'Ana is still Owner / Manager');

-- Other managers can still be managed as before.
with d as (delete from role_grants where workspace_id = (select org from ctx) and user_id = '00000000-0000-0000-0000-00000000000c' returning 1)
select t.ok((select count(*) from d) >= 1, 'The owner can revoke another manager''s roles');
select t.ok(not exists (select 1 from role_grants where workspace_id = (select org from ctx) and user_id = '00000000-0000-0000-0000-00000000000c'), 'Citra holds no roles in the organization any more');
with d as (delete from workspace_members where workspace_id = (select org from ctx) and user_id = '00000000-0000-0000-0000-00000000000c' returning 1)
select t.ok((select count(*) from d) = 1, 'The owner can remove another member');

-- Nobody is slipped into a personal workspace, even with a direct insert.
select t.refused($$
  insert into workspace_members (workspace_id, user_id)
  select id, '00000000-0000-0000-0000-00000000000b' from workspaces where kind = 'personal' and created_by = '00000000-0000-0000-0000-00000000000a'
$$, 'Members cannot be inserted into a personal workspace');
reset role;

-- 14. Rack layout: members read it, facility managers change it, bad shapes are refused.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
insert into room_layouts (workspace_id, racks)
  select org, '[{"id":"A","tiers":5,"sites":60,"areaM2":2.4},{"id":"B","tiers":3,"sites":72,"areaM2":2.4}]' from ctx;
select t.ok((select jsonb_array_length(racks) from room_layouts where workspace_id = (select org from ctx)) = 2, 'The owner saves a two-rack layout');
select t.ok((select updated_by from room_layouts where workspace_id = (select org from ctx)) = '00000000-0000-0000-0000-00000000000a', 'The layout records who changed it');
select t.refused($$ update room_layouts set racks = '[{"id":"A","tiers":0,"sites":60,"areaM2":2.4}]' where workspace_id = (select org from ctx) $$, 'A rack with zero tiers is refused');
select t.refused($$ update room_layouts set racks = '[{"id":"A","tiers":2,"sites":60,"areaM2":2.4},{"id":"a","tiers":2,"sites":60,"areaM2":2.4}]' where workspace_id = (select org from ctx) $$, 'Duplicate rack ids are refused');
select t.refused($$ update room_layouts set racks = '[]' where workspace_id = (select org from ctx) $$, 'An empty layout is refused');
select t.ok(exists (select 1 from audit_log where entity = 'room_layouts'), 'Layout changes are audited');

select t.as_user('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from room_layouts where workspace_id = (select org from ctx)) = 1, 'An operator in the organization reads the layout');
with u as (update room_layouts set racks = '[{"id":"Z","tiers":1,"sites":1,"areaM2":1}]' where workspace_id = (select org from ctx) returning 1)
select t.ok((select count(*) from u) = 0, 'An operator cannot change the layout');

select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) from room_layouts where workspace_id = (select org from ctx)) = 0, 'Non-members cannot read the layout');
reset role;

-- 15. Rack tiers are zones; crops cover tiers; one crop leads the room.
set role authenticated;
select t.as_user('00000000-0000-0000-0000-00000000000a');
create temp table room1 as select r.id, r.facility_id from growing_rooms r join facilities f on f.id = r.facility_id
  where f.name = 'Bekasi Plant' and r.name = 'Room 1';
grant select on room1 to authenticated;
update room_layouts set room_id = (select id from room1), facility_id = (select facility_id from room1) where workspace_id = (select org from ctx);
select t.ok((select count(*) from growing_zones where room_id = (select id from room1) and rack_tier is not null) = 8, 'Every tier of the layout is a zone in its room (A1-A5, B1-B3)');

select plant_on_tiers((select org from ctx), 't-lettuce', 'Lettuce', 300, current_date - 10, array['A1','A2','A3','A4','A5'], false);
select t.ok((select tiers from growing_cycles where preset_id = 't-lettuce' and room_id = (select id from room1)) = array['A1','A2','A3','A4','A5'], 'Lettuce covers rack A');
select t.ok((select c.preset_id from room_layouts l join growing_cycles c on c.id = l.lead_cycle_id where l.workspace_id = (select org from ctx)) = 't-lettuce', 'The first crop leads the room');

-- Budi, operator of Room 1, plants basil on two lettuce tiers and B1.
select t.as_user('00000000-0000-0000-0000-00000000000b');
select plant_on_tiers((select org from ctx), 't-basil', 'Basil', 90, current_date, array['A4','A5','B1'], false);
select t.ok((select tiers from growing_cycles where preset_id = 't-lettuce' and status = 'active') = array['A1','A2','A3'], 'Lettuce gives up A4 and A5');
select t.ok((select plant_count from growing_cycles where preset_id = 't-lettuce' and status = 'active') = 180, 'Lettuce keeps its plants in proportion');
select t.ok((select c.preset_id from room_layouts l join growing_cycles c on c.id = l.lead_cycle_id where l.workspace_id = (select org from ctx)) = 't-lettuce', 'Lettuce still leads');

-- A Grower-page cycle on a tier zone covers that tier and cannot double up.
select t.refused($$ insert into growing_cycles (workspace_id, facility_id, room_id, zone_id, preset_id, preset_name, plant_count, planting_date)
  select workspace_id, facility_id, room_id, id, 't-mint', 'Mint', 10, current_date from growing_zones where room_id = (select id from room1) and rack_tier = 'B1' $$, 'A tier with an active crop cannot take a second one');
insert into growing_cycles (workspace_id, facility_id, room_id, zone_id, preset_id, preset_name, plant_count, planting_date)
  select workspace_id, facility_id, room_id, id, 't-mint', 'Mint', 10, current_date from growing_zones where room_id = (select id from room1) and rack_tier = 'B2';
select t.ok((select tiers from growing_cycles where preset_id = 't-mint') = array['B2'], 'A cycle planted on zone B2 covers tier B2');

-- Planting over every lettuce tier ends it and the lead passes on.
select plant_on_tiers((select org from ctx), 't-kale', 'Kale', 60, current_date, array['A1','A2','A3'], false);
select t.ok((select status from growing_cycles where preset_id = 't-lettuce') = 'ended', 'Lettuce ends when it loses every tier');
select t.ok((select c.preset_id from room_layouts l join growing_cycles c on c.id = l.lead_cycle_id where l.workspace_id = (select org from ctx)) <> 't-lettuce', 'The lead passes to another active crop');
select set_lead_cycle((select org from ctx), (select id from growing_cycles where preset_id = 't-kale'));
select t.ok((select c.preset_id from room_layouts l join growing_cycles c on c.id = l.lead_cycle_id where l.workspace_id = (select org from ctx)) = 't-kale', 'An operator can choose the leading crop');
select t.refused($$ select plant_on_tiers((select org from ctx), 't-kale', 'Kale', 5, current_date, array['Z9'], false) $$, 'Tiers outside the layout are refused');

select t.as_user('00000000-0000-0000-0000-00000000000c');
select t.refused($$ select plant_on_tiers((select org from ctx), 't-kale', 'Kale', 5, current_date, array['B3'], false) $$, 'Non-members cannot plant on the racks');

-- Shrinking rack B removes its empty top tier zone, keeps used ones.
select t.as_user('00000000-0000-0000-0000-00000000000a');
update room_layouts set racks = '[{"id":"A","tiers":5,"sites":60,"areaM2":2.4},{"id":"B","tiers":2,"sites":72,"areaM2":2.4}]' where workspace_id = (select org from ctx);
select t.ok(not exists (select 1 from growing_zones where room_id = (select id from room1) and rack_tier = 'B3'), 'An empty tier zone goes when its tier leaves the layout');
select t.ok(exists (select 1 from growing_zones where room_id = (select id from room1) and rack_tier = 'A1'), 'Tier zones with crop history stay');
reset role;
