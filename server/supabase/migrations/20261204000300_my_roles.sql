-- VERDANT Phase 2: which roles the signed-in user holds, so the app can offer
-- the matching experiences (Grower, Operator, Manager, Engineer, Admin).
-- Display only: row-level security still decides every read and write.

create function public.my_roles(ws uuid)
returns table (role_key text, scope_type text, facility_id uuid, room_id uuid)
language sql stable security definer set search_path = public as $$
  select r.key, g.scope_type, g.facility_id, g.room_id
  from role_grants g join roles r on r.id = g.role_id
  where g.user_id = auth.uid() and g.workspace_id = ws
$$;
revoke all on function public.my_roles(uuid) from public, anon;
grant execute on function public.my_roles(uuid) to authenticated;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
