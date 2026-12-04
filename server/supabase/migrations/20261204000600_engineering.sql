-- Phase 5: engineering. Device registry with safety limits, sensor
-- calibrations and automation rules.
--
-- Nothing here talks to hardware. Devices are registered and placed; rules
-- are stored and checked against the devices' safety limits. The command
-- service that will run rules and switch real equipment arrives in Phase 6,
-- and will re-check permission and limits on every command.

-- ------------------------------------------------------------ devices
create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  zone_id      uuid,
  kind         text not null check (kind in ('sensor_node', 'light_driver', 'pump', 'fan', 'gateway')),
  name         text not null check (length(trim(name)) between 1 and 80),
  model        text check (model is null or length(model) <= 80),
  -- Serial number or MAC address printed on the unit.
  hardware_id  text check (hardware_id is null or hardware_id ~ '^[A-Za-z0-9:_.-]{1,64}$'),
  -- Free text such as "Rack 2, level 3".
  position     text check (position is null or length(position) <= 80),
  metrics      text[] not null default '{}' check (metrics <@ array['airTemp', 'humidity', 'co2', 'ppfd', 'substrateMoisture', 'waterTemp', 'tankLevel', 'airflow']),
  -- Hard limits a command may never exceed, per kind:
  --   light_driver: max_ppfd, max_photoperiod_h
  --   pump:         max_run_seconds, min_interval_minutes
  --   fan:          min_pct, max_pct
  limits       jsonb not null default '{}' check (jsonb_typeof(limits) = 'object'),
  status       text not null default 'registered' check (status in ('registered', 'retired')),
  last_seen_at timestamptz,
  created_by   uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  check (kind = 'sensor_node' or cardinality(metrics) = 0),
  unique (id, room_id, facility_id, workspace_id),
  foreign key (room_id, facility_id, workspace_id) references public.growing_rooms (id, facility_id, workspace_id) on delete restrict,
  foreign key (zone_id, room_id, facility_id, workspace_id) references public.growing_zones (id, room_id, facility_id, workspace_id) on delete restrict
);
create unique index devices_hardware_id on public.devices (workspace_id, lower(hardware_id)) where hardware_id is not null;
create index devices_room on public.devices (room_id);

-- Limits must be numbers in a sane range for the device kind.
create function public.check_device_limits() returns trigger
language plpgsql set search_path = public as $$
declare k text; v numeric;
  allowed text[] := case new.kind
    when 'light_driver' then array['max_ppfd', 'max_photoperiod_h']
    when 'pump' then array['max_run_seconds', 'min_interval_minutes']
    when 'fan' then array['min_pct', 'max_pct']
    else array[]::text[] end;
begin
  for k in select jsonb_object_keys(new.limits) loop
    if not k = any(allowed) then raise exception 'Limit % does not apply to a %', k, new.kind; end if;
    if jsonb_typeof(new.limits -> k) <> 'number' then raise exception 'Limit % must be a number', k; end if;
    v := (new.limits ->> k)::numeric;
    if (k = 'max_ppfd' and v not between 0 and 2500)
      or (k = 'max_photoperiod_h' and v not between 0 and 24)
      or (k = 'max_run_seconds' and v not between 1 and 3600)
      or (k = 'min_interval_minutes' and v not between 0 and 1440)
      or (k in ('min_pct', 'max_pct') and v not between 0 and 100) then
      raise exception 'Limit % = % is out of range', k, v;
    end if;
  end loop;
  if (new.limits ? 'min_pct') and (new.limits ? 'max_pct') and (new.limits ->> 'min_pct')::numeric > (new.limits ->> 'max_pct')::numeric then
    raise exception 'Fan minimum is above its maximum';
  end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.last_seen_at := null;
  else
    new.created_by := old.created_by; new.last_seen_at := old.last_seen_at; new.kind := old.kind;
    if (new.workspace_id, new.facility_id, new.room_id) is distinct from (old.workspace_id, old.facility_id, old.room_id) then
      raise exception 'A device cannot be moved to another room. Retire it and register it again.';
    end if;
  end if;
  return new;
end $$;
create trigger devices_limits before insert or update on public.devices for each row execute function public.check_device_limits();

-- ------------------------------------------------------------ calibrations
create table public.sensor_calibrations (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  facility_id     uuid not null,
  room_id         uuid not null,
  device_id       uuid not null,
  metric          text not null check (metric in ('airTemp', 'humidity', 'co2', 'ppfd', 'substrateMoisture', 'waterTemp', 'tankLevel', 'airflow')),
  reference_value numeric not null,
  device_value    numeric not null,
  "offset"        numeric generated always as (reference_value - device_value) stored,
  note            text check (note is null or length(note) <= 500),
  recorded_by     uuid not null default auth.uid() references auth.users (id),
  created_at      timestamptz not null default now(),
  foreign key (device_id, room_id, facility_id, workspace_id) references public.devices (id, room_id, facility_id, workspace_id) on delete cascade
);
create index sensor_calibrations_device on public.sensor_calibrations (device_id, metric, created_at desc);

create function public.check_calibration() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from devices d where d.id = new.device_id and d.kind = 'sensor_node' and new.metric = any(d.metrics) and d.status = 'registered') then
    raise exception 'That device does not measure %', new.metric;
  end if;
  new.recorded_by := auth.uid();
  return new;
end $$;
create trigger sensor_calibrations_check before insert on public.sensor_calibrations for each row execute function public.check_calibration();

-- ------------------------------------------------------------ automation rules
-- When <metric> <op> <value> in a room, do <action>. Actions on equipment
-- name a device in the same room and must stay within its limits.
create table public.automation_rules (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null,
  facility_id      uuid not null,
  room_id          uuid not null,
  name             text not null check (length(trim(name)) between 1 and 80),
  enabled          boolean not null default false,
  metric           text not null check (metric in ('airTemp', 'humidity', 'co2', 'ppfd', 'substrateMoisture', 'waterTemp', 'tankLevel', 'airflow')),
  op               text not null check (op in ('above', 'below')),
  threshold        numeric not null,
  action           text not null check (action in ('notify', 'lights_off', 'lights_dim', 'pump_run', 'fan_set')),
  device_id        uuid,
  -- lights_dim: target PPFD. pump_run: seconds. fan_set: percent.
  action_value     numeric,
  cooldown_minutes integer not null default 30 check (cooldown_minutes between 1 and 1440),
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((action = 'notify') = (device_id is null)),
  check ((action in ('lights_dim', 'pump_run', 'fan_set')) = (action_value is not null)),
  foreign key (room_id, facility_id, workspace_id) references public.growing_rooms (id, facility_id, workspace_id) on delete cascade,
  foreign key (device_id, room_id, facility_id, workspace_id) references public.devices (id, room_id, facility_id, workspace_id) on delete restrict
);
create index automation_rules_room on public.automation_rules (room_id);

-- The safety check every rule passes before it is saved.
-- Runs as owner so the device is always visible to the check, whatever the caller can read.
create function public.check_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare d devices; lim numeric;
begin
  if new.device_id is not null then
    select * into d from devices where id = new.device_id;
    if d.status <> 'registered' and new.enabled then raise exception 'That device is retired'; end if;
    if new.action in ('lights_off', 'lights_dim') and d.kind <> 'light_driver' then raise exception 'Light actions need a light driver'; end if;
    if new.action = 'pump_run' and d.kind <> 'pump' then raise exception 'Pump actions need a pump'; end if;
    if new.action = 'fan_set' and d.kind <> 'fan' then raise exception 'Fan actions need a fan'; end if;
    if new.action = 'lights_dim' then
      lim := (d.limits ->> 'max_ppfd')::numeric;
      if new.action_value < 0 or (lim is not null and new.action_value > lim) then raise exception 'Exceeds the light driver’s limit of % µmol/m²/s', lim; end if;
    elsif new.action = 'pump_run' then
      lim := coalesce((d.limits ->> 'max_run_seconds')::numeric, 0);
      if lim = 0 then raise exception 'Set the pump’s maximum run time before using it in a rule'; end if;
      if new.action_value <= 0 or new.action_value > lim then raise exception 'Exceeds the pump’s limit of % seconds', lim; end if;
      if (d.limits ? 'min_interval_minutes') and new.cooldown_minutes < (d.limits ->> 'min_interval_minutes')::numeric then
        raise exception 'Cooldown is shorter than the pump’s minimum interval of % minutes', d.limits ->> 'min_interval_minutes';
      end if;
    elsif new.action = 'fan_set' then
      if new.action_value < coalesce((d.limits ->> 'min_pct')::numeric, 0) or new.action_value > coalesce((d.limits ->> 'max_pct')::numeric, 100) then
        raise exception 'Outside the fan''s allowed range';
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); else new.created_by := old.created_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger automation_rules_check before insert or update on public.automation_rules for each row execute function public.check_rule();

-- Tightening a device's limits must not leave a rule that breaks them.
-- Runs as owner: the recheck must reach every rule, even ones the caller cannot edit.
create function public.check_rules_after_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.limits is distinct from old.limits or new.status <> old.status then
    if new.status = 'retired' then
      update automation_rules set enabled = false where device_id = new.id and enabled;
    else
      -- Re-run the rule check on every rule that uses this device.
      update automation_rules set updated_at = now() where device_id = new.id;
    end if;
  end if;
  return null;
end $$;
create trigger devices_rules_recheck after update on public.devices for each row execute function public.check_rules_after_limits();

-- ------------------------------------------------------------ audit
create trigger devices_audit             after insert or update or delete on public.devices             for each row execute function public.write_audit();
create trigger sensor_calibrations_audit after insert or update or delete on public.sensor_calibrations for each row execute function public.write_audit();
create trigger automation_rules_audit    after insert or update or delete on public.automation_rules    for each row execute function public.write_audit();

revoke all on function public.check_device_limits() from public, anon, authenticated;
revoke all on function public.check_calibration() from public, anon, authenticated;
revoke all on function public.check_rule() from public, anon, authenticated;
revoke all on function public.check_rules_after_limits() from public, anon, authenticated;

-- ------------------------------------------------------------ row-level security
alter table public.devices             enable row level security;
alter table public.sensor_calibrations enable row level security;
alter table public.automation_rules    enable row level security;

create policy devices_select on public.devices for select to authenticated
  using (public.has_perm(workspace_id, 'device.read', facility_id, room_id));
create policy devices_insert on public.devices for insert to authenticated
  with check (public.has_perm(workspace_id, 'device.configure', facility_id, room_id));
create policy devices_update on public.devices for update to authenticated
  using (public.has_perm(workspace_id, 'device.configure', facility_id, room_id))
  with check (public.has_perm(workspace_id, 'device.configure', facility_id, room_id));

create policy calibrations_select on public.sensor_calibrations for select to authenticated
  using (public.has_perm(workspace_id, 'sensor.read', facility_id, room_id));
create policy calibrations_insert on public.sensor_calibrations for insert to authenticated
  with check (public.has_perm(workspace_id, 'sensor.calibrate', facility_id, room_id));

create policy rules_select on public.automation_rules for select to authenticated
  using (public.has_perm(workspace_id, 'device.read', facility_id, room_id));
create policy rules_write on public.automation_rules for all to authenticated
  using (public.has_perm(workspace_id, 'automation.manage', facility_id, room_id))
  with check (public.has_perm(workspace_id, 'automation.manage', facility_id, room_id));

-- Devices are retired, never deleted, so their history stays. Calibrations are permanent.
grant select, insert, update on public.devices to authenticated;
grant select, insert on public.sensor_calibrations to authenticated;
grant select, insert, update, delete on public.automation_rules to authenticated;
