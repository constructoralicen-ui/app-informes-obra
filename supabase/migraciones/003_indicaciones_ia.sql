-- Indicaciones para la IA: generales (para todas las obras) y propias de cada obra.
-- Ejecutar una vez en Supabase > SQL Editor.
create table if not exists public.ajustes (
  clave text primary key,
  valor text
);
alter table public.ajustes enable row level security;
drop policy if exists "ver ajustes" on public.ajustes;
create policy "ver ajustes" on public.ajustes for select to authenticated using (true);
drop policy if exists "admin edita ajustes" on public.ajustes;
create policy "admin edita ajustes" on public.ajustes for all to authenticated
  using (public.es_admin()) with check (public.es_admin());
grant all on public.ajustes to anon, authenticated, service_role;

alter table public.obras add column if not exists indicaciones_ia text;
