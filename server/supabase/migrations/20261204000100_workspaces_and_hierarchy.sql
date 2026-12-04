-- VERDANT Phase 1: identity, workspaces and the physical growing hierarchy.
--
-- Tenant isolation rule: every tenant table carries workspace_id, and every
-- child row is tied to its parent with a composite foreign key that includes
-- workspace_id (and facility_id / room_id where relevant). A row can therefore
-- never point at a parent in another workspace, and row-level security only
-- has to look at the row's own columns.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  language     text not null default 'en' check (language in ('en', 'id')),
  created_at   timestamptz not null default now()
);

-- -------------------------------------------------------------- workspaces
create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('personal', 'organization')),
  name       text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

-- At most one personal workspace per user.
create unique index workspaces_one_personal_per_user
  on public.workspaces (created_by) where kind = 'personal';

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user on public.workspace_members (user_id);

-- Platform administrators act on the platform, not inside customer workspaces.
create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

-- ------------------------------------------------- the growing hierarchy
create table public.facilities (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 120),
  timezone     text not null default 'Asia/Jakarta',
  address      text,
  created_at   timestamptz not null default now(),
  unique (id, workspace_id)
);
create index facilities_ws on public.facilities (workspace_id);

create table public.growing_rooms (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  name         text not null check (length(trim(name)) between 1 and 120),
  created_at   timestamptz not null default now(),
  unique (id, facility_id, workspace_id),
  foreign key (facility_id, workspace_id) references public.facilities (id, workspace_id) on delete cascade
);
create index growing_rooms_facility on public.growing_rooms (facility_id);

create table public.growing_zones (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  name         text not null check (length(trim(name)) between 1 and 60),
  area_m2      numeric(8, 2) check (area_m2 is null or area_m2 > 0),
  created_at   timestamptz not null default now(),
  unique (id, room_id, facility_id, workspace_id),
  foreign key (room_id, facility_id, workspace_id) references public.growing_rooms (id, facility_id, workspace_id) on delete cascade
);
create index growing_zones_room on public.growing_zones (room_id);

create table public.racks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  zone_id      uuid not null,
  name         text not null check (length(trim(name)) between 1 and 60),
  created_at   timestamptz not null default now(),
  unique (id, zone_id, room_id, facility_id, workspace_id),
  foreign key (zone_id, room_id, facility_id, workspace_id) references public.growing_zones (id, room_id, facility_id, workspace_id) on delete cascade
);
create index racks_zone on public.racks (zone_id);

create table public.growing_levels (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  facility_id  uuid not null,
  room_id      uuid not null,
  zone_id      uuid not null,
  rack_id      uuid not null,
  level_no     int  not null check (level_no between 1 and 50),
  capacity     int  not null default 0 check (capacity >= 0),
  area_m2      numeric(8, 2) check (area_m2 is null or area_m2 > 0),
  created_at   timestamptz not null default now(),
  unique (rack_id, level_no),
  foreign key (rack_id, zone_id, room_id, facility_id, workspace_id) references public.racks (id, zone_id, room_id, facility_id, workspace_id) on delete cascade
);
create index growing_levels_rack on public.growing_levels (rack_id);
