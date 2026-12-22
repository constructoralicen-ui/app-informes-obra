-- =============================================================
-- 020: ACCESOS POR USUARIO — qué sectores de la app usa cada uno
-- Cada usuario tiene, por sector, 'ninguno' (sin acceso), 'lectura' (solo lectura) o 'edicion'.
-- Se suma a los permisos por obra (obra_miembros), que no cambian. El administrador entra a todo.
-- Todos quedan con el mismo acceso que tienen hoy: informes, partes y presupuestos en edición;
-- precios en solo lectura, o en edición para quienes ya tenían el back de presupuestos.
-- Ejecutar completo en Supabase > SQL Editor (después de 016). Se puede correr más de una vez.
-- =============================================================
begin;

-- ---------- Columnas ----------
do $$
declare s text;
begin
  -- Solo la primera vez: si se vuelve a correr, no pisa lo que el administrador ya haya cambiado
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'acceso_precios'
  ) then
    alter table public.profiles add column acceso_precios text not null default 'lectura';
    update public.profiles set acceso_precios = 'edicion' where pres_admin;
  end if;
  foreach s in array array['informes', 'partes', 'presupuestos'] loop
    execute format('alter table public.profiles add column if not exists acceso_%s text not null default ''edicion''', s);
  end loop;
  foreach s in array array['informes', 'partes', 'presupuestos', 'precios'] loop
    execute format('alter table public.profiles drop constraint if exists profiles_acceso_%s_check', s);
    execute format('alter table public.profiles add constraint profiles_acceso_%1$s_check check (acceso_%1$s in (''ninguno'', ''lectura'', ''edicion''))', s);
  end loop;
end $$;

-- ---------- Funciones ----------
-- Las mismas de la 018, por si no se llegó a ejecutar
create or replace function public.mis_obras() returns setof uuid
language sql stable security definer set search_path = public as $$
  select obra_id from obra_miembros where user_id = auth.uid();
$$;
create or replace function public.mis_obras_editor() returns setof uuid
language sql stable security definer set search_path = public as $$
  select obra_id from obra_miembros where user_id = auth.uid() and permiso = 'editor';
$$;
revoke all on function public.mis_obras(), public.mis_obras_editor() from public, anon;
grant execute on function public.mis_obras(), public.mis_obras_editor() to authenticated;

create or replace function public.mi_acceso(s text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when rol = 'admin' then 'edicion'
      when s = 'informes' then acceso_informes
      when s = 'partes' then acceso_partes
      when s = 'presupuestos' then acceso_presupuestos
      when s = 'precios' then acceso_precios
    end
    from profiles where id = auth.uid()
  ), 'ninguno');
$$;

-- Tipos de informe que el usuario puede ver o editar: 'visita' es el sector informes, 'semanal' el de partes
create or replace function public.mis_tipos_informe(editar boolean) returns setof text
language sql stable security definer set search_path = public as $$
  select t.tipo from (values ('visita', 'informes'), ('semanal', 'partes')) as t(tipo, sector)
  where mi_acceso(t.sector) = 'edicion' or (not editar and mi_acceso(t.sector) = 'lectura');
$$;

create or replace function public.mis_informes(editar boolean) returns setof uuid
language sql stable security definer set search_path = public as $$
  select i.id from informes i
  where i.obra_id in (select obra_id from obra_miembros where user_id = auth.uid() and (not editar or permiso = 'editor'))
    and i.tipo in (select mis_tipos_informe(editar));
$$;

create or replace function public.puede_ver_informe(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from informes x where x.id = i
    and es_miembro(x.obra_id) and x.tipo in (select mis_tipos_informe(false)));
$$;
create or replace function public.puede_editar_informe(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from informes x where x.id = i
    and puede_editar(x.obra_id) and x.tipo in (select mis_tipos_informe(true)));
$$;

revoke all on function public.mi_acceso(text), public.mis_tipos_informe(boolean), public.mis_informes(boolean),
  public.puede_ver_informe(uuid), public.puede_editar_informe(uuid) from public, anon;
grant execute on function public.mi_acceso(text), public.mis_tipos_informe(boolean), public.mis_informes(boolean),
  public.puede_ver_informe(uuid), public.puede_editar_informe(uuid) to authenticated;

-- El back de presupuestos pasa a ser el sector precios en edición (profiles.pres_admin queda sin uso)
create or replace function public.pres_es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select mi_acceso('precios') = 'edicion';
$$;

-- ---------- Informes y partes ----------
drop policy if exists "ver informes" on public.informes;
create policy "ver informes" on public.informes for select to authenticated
  using ((select public.es_admin())
    or (obra_id in (select public.mis_obras()) and tipo in (select public.mis_tipos_informe(false))));
drop policy if exists "crear informes" on public.informes;
create policy "crear informes" on public.informes for insert to authenticated
  with check (public.puede_editar(obra_id) and autor_id = auth.uid() and tipo in (select public.mis_tipos_informe(true)));
drop policy if exists "editar informes" on public.informes;
create policy "editar informes" on public.informes for update to authenticated
  using (public.puede_editar(obra_id) and tipo in (select public.mis_tipos_informe(true)))
  with check (public.puede_editar(obra_id) and tipo in (select public.mis_tipos_informe(true)));
drop policy if exists "borrar informes" on public.informes;
create policy "borrar informes" on public.informes for delete to authenticated
  using ((select public.es_admin())
    or (autor_id = (select auth.uid()) and tipo in (select public.mis_tipos_informe(true))));

drop policy if exists "ver tandas" on public.tandas;
create policy "ver tandas" on public.tandas for select to authenticated
  using ((select public.es_admin())
    or (obra_id in (select public.mis_obras()) and exists (select 1 from public.mis_tipos_informe(false))));
drop policy if exists "crear tandas" on public.tandas;
create policy "crear tandas" on public.tandas for insert to authenticated
  with check (public.puede_editar(obra_id) and exists (select 1 from public.mis_tipos_informe(true)));

drop policy if exists "ver tareas" on public.tareas;
create policy "ver tareas" on public.tareas for select to authenticated
  using ((select public.es_admin())
    or (obra_id in (select public.mis_obras()) and informe_id in (select public.mis_informes(false))));
drop policy if exists "gestionar tareas" on public.tareas;
create policy "gestionar tareas" on public.tareas for all to authenticated
  using ((select public.es_admin())
    or (obra_id in (select public.mis_obras_editor()) and informe_id in (select public.mis_informes(true))))
  with check (public.puede_editar(obra_id) and public.puede_editar_informe(informe_id));

drop policy if exists "ver archivos" on public.archivos;
create policy "ver archivos" on public.archivos for select to authenticated
  using ((select public.es_admin()) or informe_id in (select public.mis_informes(false)));
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using ((select public.es_admin()) or informe_id in (select public.mis_informes(true)))
  with check (exists (
    select 1 from informes i
    where i.id = informe_id
      and public.puede_editar_informe(i.id)
      and storage_path like i.obra_id::text || '/' || i.id::text || '/%'
  ));

-- Fotos y audios: <obra_id>/<informe_id>/<nombre>
drop policy if exists "leer evidencias" on storage.objects;
create policy "leer evidencias" on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and public.es_miembro(((storage.foldername(name))[1])::uuid)
    and public.puede_ver_informe(((storage.foldername(name))[2])::uuid));
drop policy if exists "subir evidencias" on storage.objects;
create policy "subir evidencias" on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and public.puede_editar(((storage.foldername(name))[1])::uuid)
    and public.puede_editar_informe(((storage.foldername(name))[2])::uuid));
drop policy if exists "borrar evidencias" on storage.objects;
create policy "borrar evidencias" on storage.objects for delete to authenticated
  using (bucket_id = 'evidencias' and public.puede_editar(((storage.foldername(name))[1])::uuid)
    and public.puede_editar_informe(((storage.foldername(name))[2])::uuid));

-- ---------- Presupuestos ----------
create or replace function public.pres_mis_visibles() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from pres_presupuestos
  where (select mi_acceso('presupuestos')) <> 'ninguno'
    and (autor_id = auth.uid() or obra_id in (select mis_obras()));
$$;
create or replace function public.pres_mis_editables() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from pres_presupuestos
  where (select mi_acceso('presupuestos')) = 'edicion'
    and (autor_id = auth.uid() or obra_id in (select mis_obras_editor()));
$$;
create or replace function public.pres_puede_ver(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (mi_acceso('presupuestos') <> 'ninguno' and exists (
    select 1 from pres_presupuestos x
    where x.id = p and (x.autor_id = auth.uid() or (x.obra_id is not null and public.es_miembro(x.obra_id)))
  ));
$$;
create or replace function public.pres_puede_editar(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (mi_acceso('presupuestos') = 'edicion' and exists (
    select 1 from pres_presupuestos x
    where x.id = p and (x.autor_id = auth.uid() or (x.obra_id is not null and public.puede_editar(x.obra_id)))
  ));
$$;

drop policy if exists "ver presupuestos" on public.pres_presupuestos;
create policy "ver presupuestos" on public.pres_presupuestos for select to authenticated
  using ((select public.es_admin())
    or ((select public.mi_acceso('presupuestos')) <> 'ninguno'
      and (autor_id = (select auth.uid()) or obra_id in (select public.mis_obras()))));
drop policy if exists "crear presupuestos" on public.pres_presupuestos;
create policy "crear presupuestos" on public.pres_presupuestos for insert to authenticated
  with check (autor_id = auth.uid() and (select public.mi_acceso('presupuestos')) = 'edicion'
    and (obra_id is null or public.es_miembro(obra_id)));
drop policy if exists "borrar presupuestos" on public.pres_presupuestos;
create policy "borrar presupuestos" on public.pres_presupuestos for delete to authenticated
  using ((select public.es_admin())
    or (autor_id = (select auth.uid()) and (select public.mi_acceso('presupuestos')) = 'edicion'));

drop policy if exists "proponer tarea" on public.pres_tareas_nuevas;
create policy "proponer tarea" on public.pres_tareas_nuevas for insert to authenticated
  with check (autor_id = auth.uid() and estado = 'pendiente' and (select public.mi_acceso('presupuestos')) = 'edicion');
drop policy if exists "corregir tarea propuesta" on public.pres_tareas_nuevas;
create policy "corregir tarea propuesta" on public.pres_tareas_nuevas for update to authenticated
  using (autor_id = auth.uid() and estado = 'pendiente' and (select public.mi_acceso('presupuestos')) = 'edicion')
  with check (autor_id = auth.uid() and estado = 'pendiente' and (select public.mi_acceso('presupuestos')) = 'edicion');

-- ---------- Precios ----------
-- La planilla madre la leen la consulta de precios y los presupuestos: alcanza con tener uno de los dos sectores
do $$
declare t text;
begin
  foreach t in array array['pres_rubros', 'pres_tareas', 'pres_materiales', 'pres_consumos', 'pres_rubros_materiales'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "ver %1$s" on public.%1$I', t);
      execute format('create policy "ver %1$s" on public.%1$I for select to authenticated
        using ((select public.mi_acceso(''precios'')) <> ''ninguno'' or (select public.mi_acceso(''presupuestos'')) <> ''ninguno'')', t);
    end if;
  end loop;
end $$;

commit;

-- Para revisar: cómo quedó cada usuario
select nombre, email, rol, acceso_informes, acceso_partes, acceso_presupuestos, acceso_precios
from public.profiles order by nombre;
