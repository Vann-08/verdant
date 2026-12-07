-- Configurable rack layout for the dashboard's growing room.
--
-- Until now the dashboard assumed three racks (A, B, C) of four tiers with 72
-- plant sites each. This table stores the layout per workspace so everyone in
-- the workspace sees the same racks: how many racks, how many tiers each rack
-- has, and how many plant sites and how much canopy area each tier holds.
--
-- One row per workspace. A workspace without a row uses the classic
-- 3 × 4 layout. Anyone in the workspace may read it; changing it needs
-- facility.manage (Individual Grower and Manager hold it).

create table public.room_layouts (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  id           uuid not null default gen_random_uuid() unique,
  -- [{ "id": "A", "tiers": 4, "sites": 72, "areaM2": 2.4 }, ...] in display order.
  racks        jsonb not null,
  updated_by   uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);

-- Keeps the JSON in the shape the app reads, so a bad client cannot store a
-- layout that breaks the dashboard for everyone else.
create function public.check_room_layout() returns trigger
language plpgsql set search_path = public as $$
declare r jsonb; ids text[] := array[]::text[]; rid text;
begin
  if jsonb_typeof(new.racks) <> 'array' then raise exception 'Layout must be a list of racks'; end if;
  if jsonb_array_length(new.racks) not between 1 and 26 then raise exception 'A room holds 1 to 26 racks'; end if;
  for r in select * from jsonb_array_elements(new.racks) loop
    if jsonb_typeof(r) <> 'object' then raise exception 'Each rack must be an object'; end if;
    rid := r ->> 'id';
    if rid is null or rid !~ '^[A-Za-z]{1,3}$' then raise exception 'Rack name must be 1 to 3 letters'; end if;
    if upper(rid) = any(ids) then raise exception 'Rack % appears twice', rid; end if;
    ids := ids || upper(rid);
    if jsonb_typeof(r -> 'tiers') <> 'number' or (r ->> 'tiers')::numeric not between 1 and 12 or (r ->> 'tiers')::numeric % 1 <> 0 then
      raise exception 'Rack % needs 1 to 12 tiers', rid; end if;
    if jsonb_typeof(r -> 'sites') <> 'number' or (r ->> 'sites')::numeric not between 1 and 1000 or (r ->> 'sites')::numeric % 1 <> 0 then
      raise exception 'Rack % needs 1 to 1000 plant sites per tier', rid; end if;
    if jsonb_typeof(r -> 'areaM2') <> 'number' or (r ->> 'areaM2')::numeric not between 0.1 and 100 then
      raise exception 'Rack % needs a tier area between 0.1 and 100 m²', rid; end if;
  end loop;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger room_layouts_check before insert or update on public.room_layouts
  for each row execute function public.check_room_layout();

create trigger room_layouts_audit after insert or update or delete on public.room_layouts
  for each row execute function public.write_audit();

alter table public.room_layouts enable row level security;

create policy room_layouts_select on public.room_layouts for select to authenticated
  using (public.is_member(workspace_id));
create policy room_layouts_insert on public.room_layouts for insert to authenticated
  with check (public.has_perm(workspace_id, 'facility.manage'));
create policy room_layouts_update on public.room_layouts for update to authenticated
  using (public.has_perm(workspace_id, 'facility.manage'))
  with check (public.has_perm(workspace_id, 'facility.manage'));
create policy room_layouts_delete on public.room_layouts for delete to authenticated
  using (public.has_perm(workspace_id, 'facility.manage'));

grant select, insert, update, delete on public.room_layouts to authenticated;
