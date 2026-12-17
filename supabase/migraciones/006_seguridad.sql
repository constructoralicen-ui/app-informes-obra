-- Ajustes de seguridad (revisión 2026-12-17).
-- Ejecutar una vez en Supabase > SQL Editor. Se puede correr más de una vez sin problema.

-- 1) Visitantes sin iniciar sesión (rol "anon"): no necesitan tocar ninguna tabla.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 2) Perfiles: cada usuario ve el suyo, los de quienes comparten alguna obra con él
--    y los administradores. El admin ve todos.
create or replace function public.comparte_obra(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from obra_miembros a
    join obra_miembros b on b.obra_id = a.obra_id
    where a.user_id = auth.uid() and b.user_id = u
  );
$$;
revoke execute on function public.comparte_obra(uuid) from anon;

drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated
  using (id = auth.uid() or rol = 'admin' or public.es_admin() or public.comparte_obra(id));

-- 3) Ajustes: la clave secreta de la sincronización con ClickUp solo la ve el admin.
drop policy if exists "ver ajustes" on public.ajustes;
create policy "ver ajustes" on public.ajustes for select to authenticated
  using (public.es_admin() or clave not in ('clickup_webhooks'));

-- 4) Archivos: la ruta del archivo tiene que ser de la misma obra y del mismo informe.
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using (exists (select 1 from informes i where i.id = informe_id and public.puede_editar(i.obra_id)))
  with check (exists (
    select 1 from informes i
    where i.id = informe_id
      and public.puede_editar(i.obra_id)
      and storage_path like i.obra_id::text || '/' || i.id::text || '/%'
  ));

-- 5) Informes: al editar no se puede cambiar el autor ni pasar el informe a una obra ajena.
drop policy if exists "editar informes" on public.informes;
create policy "editar informes" on public.informes for update to authenticated
  using (public.puede_editar(obra_id))
  with check (public.puede_editar(obra_id));

-- 6) Revisión: debería devolver CERO filas (todas las tablas con seguridad por filas activa).
select tablename as tabla_sin_proteccion
from pg_tables
where schemaname = 'public' and rowsecurity = false;
