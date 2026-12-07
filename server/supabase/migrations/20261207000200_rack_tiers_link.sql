-- Connects the dashboard's racks to the grower records.
--
-- Run after 20261207000100_room_layout.sql.
--
-- * A rack layout stands in one growing room. Every tier of every rack becomes
--   a growing zone in that room, named after the tier ("A1", "B3"), so the
--   Grower pages can plant on a tier and the dashboard shows it there.
-- * A growing cycle can cover several tiers (a whole rack, or single tiers).
--   A tier holds at most one active cycle.
-- * One active cycle leads the room: climate, lighting and irrigation targets
--   follow its plant.
-- * plant_on_tiers() plants a crop on tiers in one transaction, taking those
--   tiers away from the crops growing there (a crop left without tiers ends).

-- ------------------------------------------------ layout: room and leading crop
alter table public.room_layouts
  add column facility_id   uuid,
  add column room_id       uuid,
  add column lead_cycle_id uuid references public.growing_cycles (id) on delete set null,
  add constraint room_layouts_room foreign key (room_id, facility_id, workspace_id)
    references public.growing_rooms (id, facility_id, workspace_id) on delete set null (room_id, facility_id),
  add constraint room_layouts_room_both check ((room_id is null) = (facility_id is null));

-- Rooms the layout may stand in must belong to the same workspace (the
-- foreign key already guarantees it); default to the workspace's first room.
create function public.room_layout_default_room() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.room_id is null then
    select r.id, r.facility_id into new.room_id, new.facility_id
      from growing_rooms r where r.workspace_id = new.workspace_id
      order by r.created_at, r.id limit 1;
  end if;
  return new;
end $$;
create trigger room_layouts_room before insert or update on public.room_layouts
  for each row execute function public.room_layout_default_room();

-- ------------------------------------------------ tiers are zones
alter table public.growing_zones
  add column rack_tier text check (rack_tier is null or rack_tier ~ '^[A-Z]{1,3}[0-9]{1,2}$');
create unique index growing_zones_rack_tier on public.growing_zones (room_id, rack_tier) where rack_tier is not null;

-- Keeps one zone per tier in the layout's room. Tiers that left the layout
-- lose their zone unless a cycle or device still points at it.
create function public.sync_rack_zones() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int; tier text; tiers text[] := array[]::text[];
begin
  if new.room_id is null then return null; end if;
  for r in select * from jsonb_array_elements(new.racks) loop
    for n in 1 .. (r ->> 'tiers')::int loop
      tier := upper(r ->> 'id') || n;
      tiers := tiers || tier;
      insert into growing_zones (workspace_id, facility_id, room_id, name, area_m2, rack_tier)
        values (new.workspace_id, new.facility_id, new.room_id, tier, (r ->> 'areaM2')::numeric, tier)
        on conflict (room_id, rack_tier) where rack_tier is not null
        do update set area_m2 = excluded.area_m2;
    end loop;
  end loop;
  delete from growing_zones z
    where z.room_id = new.room_id and z.rack_tier is not null and not (z.rack_tier = any(tiers))
      and not exists (select 1 from growing_cycles c where c.zone_id = z.id)
      and not exists (select 1 from devices d where d.zone_id = z.id);
  return null;
end $$;
create trigger room_layouts_zones after insert or update of racks, room_id on public.room_layouts
  for each row execute function public.sync_rack_zones();

-- ------------------------------------------------ cycles cover tiers
alter table public.growing_cycles
  add column tiers text[] not null default '{}'
    check (cardinality(tiers) <= 312 and array_to_string(tiers, ',') ~ '^([A-Z]{1,3}[0-9]{1,2}(,|$))*$');
create index growing_cycles_tiers on public.growing_cycles using gin (tiers) where status = 'active';

-- A cycle planted on a tier zone covers that tier; an active tier holds one crop.
create function public.check_cycle_tiers() returns trigger
language plpgsql security definer set search_path = public as $$
declare own text; clash text;
begin
  if cardinality(new.tiers) = 0 then
    select rack_tier into own from growing_zones where id = new.zone_id;
    if own is not null then new.tiers := array[own]; end if;
  end if;
  if new.status = 'active' and cardinality(new.tiers) > 0 then
    select u.tier into clash from growing_cycles c cross join lateral unnest(c.tiers) as u(tier)
      where c.room_id = new.room_id and c.status = 'active' and c.id <> new.id and u.tier = any(new.tiers) limit 1;
    if clash is not null then raise exception 'Tier % already has an active crop', clash; end if;
  end if;
  return new;
end $$;
create trigger growing_cycles_tiers before insert or update on public.growing_cycles
  for each row execute function public.check_cycle_tiers();

-- When the leading cycle ends, the oldest other active crop in the room leads.
create function public.pass_on_lead() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    update room_layouts l set lead_cycle_id = (
      select c.id from growing_cycles c
      where c.room_id = l.room_id and c.status = 'active' and c.id <> new.id and cardinality(c.tiers) > 0
      order by c.planting_date, c.created_at limit 1)
    where l.lead_cycle_id = new.id;
  end if;
  return null;
end $$;
create trigger growing_cycles_lead after update on public.growing_cycles
  for each row execute function public.pass_on_lead();

-- ------------------------------------------------ leading crop
-- Choosing which crop leads is a growing decision, so it needs permission to
-- plant or change cycles in the room, not facility.manage.
create function public.set_lead_cycle(ws uuid, cycle uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c growing_cycles;
begin
  select * into c from growing_cycles where id = cycle and workspace_id = ws and status = 'active';
  if c.id is null then raise exception 'That crop is not growing here'; end if;
  if not exists (select 1 from room_layouts where workspace_id = ws and room_id = c.room_id) then
    raise exception 'That crop is not on the racks';
  end if;
  if not (public.has_perm(ws, 'growing_cycle.update', c.facility_id, c.room_id)
          or public.has_perm(ws, 'growing_cycle.create', c.facility_id, c.room_id)) then
    raise exception 'Your role does not allow this here.' using errcode = '42501';
  end if;
  update room_layouts set lead_cycle_id = c.id where workspace_id = ws;
end $$;

-- ------------------------------------------------ planting on tiers
-- Runs with the caller's rights: row-level security decides whether they may
-- create and change cycles in the room.
create function public.plant_on_tiers(
  ws uuid, p_preset_id text, p_preset_name text, p_plant_count int, p_planting_date date, p_tiers text[], p_lead boolean
) returns uuid
language plpgsql set search_path = public as $$
declare lay room_layouts; zone uuid; c growing_cycles; keep text[]; new_id uuid;
begin
  select * into lay from room_layouts where workspace_id = ws;
  if lay.room_id is null then raise exception 'Save the rack layout first'; end if;
  if cardinality(p_tiers) = 0 then raise exception 'Pick at least one tier'; end if;
  select id into zone from growing_zones where room_id = lay.room_id and rack_tier = p_tiers[1];
  if zone is null or exists (
    select 1 from unnest(p_tiers) t where not exists (select 1 from growing_zones z where z.room_id = lay.room_id and z.rack_tier = t)
  ) then raise exception 'Those tiers are not in the rack layout'; end if;

  for c in select * from growing_cycles where room_id = lay.room_id and status = 'active' and tiers && p_tiers for update loop
    keep := array(select t from unnest(c.tiers) with ordinality u(t, i) where not (t = any(p_tiers)) order by i);
    if cardinality(keep) = 0 then
      update growing_cycles set status = 'ended', ended_on = greatest(current_date, planting_date) where id = c.id;
    else
      update growing_cycles set tiers = keep,
        plant_count = greatest(1, round(c.plant_count::numeric * cardinality(keep) / cardinality(c.tiers))::int)
      where id = c.id;
    end if;
  end loop;

  insert into growing_cycles (workspace_id, facility_id, room_id, zone_id, preset_id, preset_name, plant_count, planting_date, tiers)
    values (ws, lay.facility_id, lay.room_id, zone, p_preset_id, p_preset_name, p_plant_count, p_planting_date, p_tiers)
    returning id into new_id;

  if p_lead or (select lead_cycle_id from room_layouts where workspace_id = ws) is null then
    perform public.set_lead_cycle(ws, new_id);
  end if;
  return new_id;
end $$;

revoke all on function public.room_layout_default_room() from public, anon, authenticated;
revoke all on function public.sync_rack_zones() from public, anon, authenticated;
revoke all on function public.check_cycle_tiers() from public, anon, authenticated;
revoke all on function public.pass_on_lead() from public, anon, authenticated;
revoke all on function public.set_lead_cycle(uuid, uuid) from public, anon;
revoke all on function public.plant_on_tiers(uuid, text, text, int, date, text[], boolean) from public, anon;
grant execute on function public.set_lead_cycle(uuid, uuid) to authenticated;
grant execute on function public.plant_on_tiers(uuid, text, text, int, date, text[], boolean) to authenticated;

-- Existing layouts: pick their room and create the tier zones.
update public.room_layouts set racks = racks;
