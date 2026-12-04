-- Phase 3: the grower experience.
-- Several growing cycles at once, care task completions and custom tasks,
-- plant health entries with manual readings, and harvest records.
-- Every row carries workspace, facility and room so scoped grants and tenant
-- isolation work the same way as the facility hierarchy. All four tables are
-- audited.

-- ------------------------------------------------------------ growing cycles
create table public.growing_cycles (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  facility_id   uuid not null,
  room_id       uuid not null,
  zone_id       uuid not null,
  preset_id     text not null check (length(preset_id) between 1 and 80),
  -- Custom presets live in the browser until Phase 4; keep a copy of the
  -- display basics so other members can still read the cycle.
  preset_name   text not null check (length(trim(preset_name)) between 1 and 120),
  name          text check (name is null or length(trim(name)) between 1 and 120),
  plant_count   integer not null check (plant_count between 1 and 100000),
  planting_date date not null,
  status        text not null default 'active' check (status in ('active', 'harvested', 'ended')),
  ended_on      date,
  created_by    uuid not null default auth.uid() references auth.users (id),
  created_at    timestamptz not null default now(),
  check ((status = 'active') = (ended_on is null)),
  check (ended_on is null or ended_on >= planting_date),
  unique (id, room_id, facility_id, workspace_id),
  foreign key (zone_id, room_id, facility_id, workspace_id)
    references public.growing_zones (id, room_id, facility_id, workspace_id) on delete restrict
);
create index growing_cycles_ws on public.growing_cycles (workspace_id, status);

-- ------------------------------------------------------------ care tasks
-- Reminders are generated in the app from each cycle's preset. A row here is
-- either a custom task (task_key = 'custom'), or the record that a generated
-- reminder (task_key like 'water:2026-12-05') was done.
create table public.care_tasks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  cycle_id     uuid not null,
  task_key     text not null check (task_key ~ '^(custom|[a-z]+:\d{4}-\d{2}-\d{2})$'),
  title        text check (title is null or length(trim(title)) between 1 and 200),
  due_on       date not null,
  done_at      timestamptz,
  done_by      uuid references auth.users (id),
  created_by   uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  check (task_key <> 'custom' or title is not null),
  check ((done_at is null) = (done_by is null)),
  foreign key (cycle_id, room_id, facility_id, workspace_id)
    references public.growing_cycles (id, room_id, facility_id, workspace_id) on delete cascade
);
-- One completion per generated reminder.
create unique index care_tasks_generated on public.care_tasks (cycle_id, task_key) where task_key <> 'custom';
create index care_tasks_ws on public.care_tasks (workspace_id, due_on);

-- ------------------------------------------------------------ plant health
create table public.plant_health (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  cycle_id     uuid not null,
  observed_on  date not null,
  condition    text not null check (condition in ('good', 'fair', 'poor')),
  symptoms     text[] not null default '{}' check (cardinality(symptoms) <= 12),
  height_cm    numeric(6, 1) check (height_cm is null or height_cm between 0 and 1000),
  leaf_count   integer check (leaf_count is null or leaf_count between 0 and 10000),
  -- Manual readings, for growers without sensors. Never mixed with sensor data.
  air_temp_c   numeric(4, 1) check (air_temp_c is null or air_temp_c between -20 and 60),
  humidity_pct numeric(4, 1) check (humidity_pct is null or humidity_pct between 0 and 100),
  ph           numeric(3, 1) check (ph is null or ph between 0 and 14),
  ec_ms        numeric(4, 2) check (ec_ms is null or ec_ms between 0 and 20),
  water_temp_c numeric(4, 1) check (water_temp_c is null or water_temp_c between -5 and 50),
  note         text check (note is null or length(note) <= 2000),
  -- A small JPEG data URL, resized in the browser. Storage buckets arrive later.
  photo        text check (photo is null or (photo like 'data:image/jpeg;base64,%' and length(photo) <= 300000)),
  recorded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  foreign key (cycle_id, room_id, facility_id, workspace_id)
    references public.growing_cycles (id, room_id, facility_id, workspace_id) on delete cascade
);
create index plant_health_cycle on public.plant_health (cycle_id, observed_on desc);

-- ------------------------------------------------------------ harvests
create table public.harvests (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  cycle_id     uuid not null,
  harvested_on date not null,
  weight_g     numeric(10, 1) not null check (weight_g > 0 and weight_g <= 10000000),
  plant_count  integer check (plant_count is null or plant_count between 1 and 100000),
  grade        text not null default 'standard' check (grade in ('premium', 'standard', 'reject')),
  note         text check (note is null or length(note) <= 2000),
  recorded_by  uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now(),
  foreign key (cycle_id, room_id, facility_id, workspace_id)
    references public.growing_cycles (id, room_id, facility_id, workspace_id) on delete cascade
);
create index harvests_ws on public.harvests (workspace_id, harvested_on desc);

-- ------------------------------------------------------------ audit
create trigger growing_cycles_audit after insert or update or delete on public.growing_cycles for each row execute function public.write_audit();
create trigger care_tasks_audit     after insert or update or delete on public.care_tasks     for each row execute function public.write_audit();
create trigger plant_health_audit   after insert or update or delete on public.plant_health   for each row execute function public.write_audit();
create trigger harvests_audit       after insert or update or delete on public.harvests       for each row execute function public.write_audit();

-- Who created or recorded a row is never taken from the client.
create function public.stamp_actor() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'growing_cycles' or tg_table_name = 'care_tasks' then new.created_by := auth.uid(); end if;
    if tg_table_name = 'plant_health' or tg_table_name = 'harvests' then new.recorded_by := auth.uid(); end if;
  else
    if tg_table_name = 'growing_cycles' or tg_table_name = 'care_tasks' then new.created_by := old.created_by; end if;
    if tg_table_name = 'plant_health' or tg_table_name = 'harvests' then new.recorded_by := old.recorded_by; end if;
  end if;
  if tg_table_name = 'care_tasks' then
    new.done_by := case when new.done_at is null then null else auth.uid() end;
    if tg_op = 'UPDATE' then
      -- Ticking a task off changes nothing else about it.
      new.task_key := old.task_key; new.cycle_id := old.cycle_id; new.workspace_id := old.workspace_id;
      new.facility_id := old.facility_id; new.room_id := old.room_id;
      if old.task_key <> 'custom' then new.title := old.title; new.due_on := old.due_on; end if;
    end if;
  end if;
  return new;
end $$;
create trigger growing_cycles_actor before insert or update on public.growing_cycles for each row execute function public.stamp_actor();
create trigger care_tasks_actor     before insert or update on public.care_tasks     for each row execute function public.stamp_actor();
create trigger plant_health_actor   before insert or update on public.plant_health   for each row execute function public.stamp_actor();
create trigger harvests_actor       before insert or update on public.harvests       for each row execute function public.stamp_actor();

-- A cycle cannot move to another workspace, facility, room or zone.
create function public.freeze_cycle_place() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.workspace_id, new.facility_id, new.room_id, new.zone_id) is distinct from (old.workspace_id, old.facility_id, old.room_id, old.zone_id) then
    raise exception 'A growing cycle cannot be moved';
  end if;
  return new;
end $$;
create trigger growing_cycles_place before update on public.growing_cycles for each row execute function public.freeze_cycle_place();

revoke all on function public.stamp_actor() from public, anon, authenticated;
revoke all on function public.freeze_cycle_place() from public, anon, authenticated;

-- ------------------------------------------------------------ row-level security
alter table public.growing_cycles enable row level security;
alter table public.care_tasks     enable row level security;
alter table public.plant_health   enable row level security;
alter table public.harvests       enable row level security;

create policy cycles_select on public.growing_cycles for select to authenticated
  using (public.has_perm(workspace_id, 'plant.read', facility_id, room_id));
create policy cycles_insert on public.growing_cycles for insert to authenticated
  with check (public.has_perm(workspace_id, 'growing_cycle.create', facility_id, room_id));
create policy cycles_update on public.growing_cycles for update to authenticated
  using (public.has_perm(workspace_id, 'growing_cycle.update', facility_id, room_id))
  with check (public.has_perm(workspace_id, 'growing_cycle.update', facility_id, room_id));
create policy cycles_delete on public.growing_cycles for delete to authenticated
  using (public.has_perm(workspace_id, 'growing_cycle.update', facility_id, room_id));

create policy care_select on public.care_tasks for select to authenticated
  using (public.has_perm(workspace_id, 'plant.read', facility_id, room_id));
-- Completing a generated reminder needs task.complete; adding a custom task needs task.assign.
create policy care_insert on public.care_tasks for insert to authenticated
  with check (case when task_key = 'custom'
    then public.has_perm(workspace_id, 'task.assign', facility_id, room_id)
    else done_at is not null and public.has_perm(workspace_id, 'task.complete', facility_id, room_id) end);
create policy care_update on public.care_tasks for update to authenticated
  using (public.has_perm(workspace_id, 'task.complete', facility_id, room_id))
  with check (public.has_perm(workspace_id, 'task.complete', facility_id, room_id));
create policy care_delete on public.care_tasks for delete to authenticated
  using (case when task_key = 'custom'
    then public.has_perm(workspace_id, 'task.assign', facility_id, room_id)
    else public.has_perm(workspace_id, 'task.complete', facility_id, room_id) end);

create policy health_select on public.plant_health for select to authenticated
  using (public.has_perm(workspace_id, 'plant.read', facility_id, room_id));
create policy health_insert on public.plant_health for insert to authenticated
  with check (public.has_perm(workspace_id, 'activity.log', facility_id, room_id));
create policy health_delete on public.plant_health for delete to authenticated
  using (recorded_by = auth.uid() or public.has_perm(workspace_id, 'growing_cycle.update', facility_id, room_id));

create policy harvests_select on public.harvests for select to authenticated
  using (public.has_perm(workspace_id, 'plant.read', facility_id, room_id));
create policy harvests_insert on public.harvests for insert to authenticated
  with check (public.has_perm(workspace_id, 'harvest.record', facility_id, room_id));
create policy harvests_delete on public.harvests for delete to authenticated
  using (public.has_perm(workspace_id, 'harvest.record', facility_id, room_id)
         and (recorded_by = auth.uid() or public.has_perm(workspace_id, 'growing_cycle.update', facility_id, room_id)));

grant select, insert, update, delete on public.growing_cycles, public.care_tasks to authenticated;
grant select, insert, delete on public.plant_health, public.harvests to authenticated;
