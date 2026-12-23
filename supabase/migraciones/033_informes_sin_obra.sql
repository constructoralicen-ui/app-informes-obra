-- =============================================================
-- 033: INFORMES Y PARTES SIN OBRA
-- Permite cargar un informe de visita o un parte semanal sin obra y asignársela después.
-- Mientras no tiene obra lo ven y editan solo quien lo cargó (con su sector) y los administradores.
-- Con obra, los permisos quedan igual que antes.
-- Ejecutar completo en Supabase > SQL Editor. Se puede correr más de una vez.
-- =============================================================
begin;

alter table public.informes alter column obra_id drop not null;
alter table public.tareas alter column obra_id drop not null;
alter table public.tandas alter column obra_id drop not null;
-- La tanda se crea antes que sus informes: sin obra, hace falta saber de quién es
alter table public.tandas add column if not exists autor_id uuid default auth.uid() references public.profiles(id) on delete set null;

create index if not exists informes_sin_obra_idx on public.informes (autor_id) where obra_id is null;

-- ---------- Quién ve y edita ----------
create or replace function public.mis_informes(editar boolean) returns setof uuid
language sql stable security definer set search_path = public as $$
  select i.id from informes i
  where (i.obra_id in (select obra_id from obra_miembros where user_id = auth.uid() and (not editar or permiso = 'editor'))
      or (i.obra_id is null and i.autor_id = auth.uid()))
    and i.tipo in (select mis_tipos_informe(editar));
$$;
create or replace function public.puede_ver_informe(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from informes x where x.id = i
    and (es_miembro(x.obra_id) or (x.obra_id is null and x.autor_id = auth.uid()))
    and x.tipo in (select mis_tipos_informe(false)));
$$;
create or replace function public.puede_editar_informe(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from informes x where x.id = i
    and (puede_editar(x.obra_id) or (x.obra_id is null and x.autor_id = auth.uid()))
    and x.tipo in (select mis_tipos_informe(true)));
$$;

drop policy if exists "ver informes" on public.informes;
create policy "ver informes" on public.informes for select to authenticated
  using ((select public.es_admin())
    or ((obra_id in (select public.mis_obras()) or (obra_id is null and autor_id = (select auth.uid())))
      and tipo in (select public.mis_tipos_informe(false))));
drop policy if exists "crear informes" on public.informes;
create policy "crear informes" on public.informes for insert to authenticated
  with check ((obra_id is null or public.puede_editar(obra_id)) and autor_id = auth.uid() and tipo in (select public.mis_tipos_informe(true)));
drop policy if exists "editar informes" on public.informes;
create policy "editar informes" on public.informes for update to authenticated
  using ((public.puede_editar(obra_id) or (obra_id is null and autor_id = auth.uid())) and tipo in (select public.mis_tipos_informe(true)))
  with check ((public.puede_editar(obra_id) or (obra_id is null and autor_id = auth.uid())) and tipo in (select public.mis_tipos_informe(true)));

drop policy if exists "ver tandas" on public.tandas;
create policy "ver tandas" on public.tandas for select to authenticated
  using ((select public.es_admin())
    or ((obra_id in (select public.mis_obras()) or (obra_id is null and autor_id = (select auth.uid())))
      and exists (select 1 from public.mis_tipos_informe(false))));
drop policy if exists "crear tandas" on public.tandas;
create policy "crear tandas" on public.tandas for insert to authenticated
  with check ((public.puede_editar(obra_id) or (obra_id is null and autor_id = auth.uid()))
    and exists (select 1 from public.mis_tipos_informe(true)));

drop policy if exists "ver tareas" on public.tareas;
create policy "ver tareas" on public.tareas for select to authenticated
  using ((select public.es_admin())
    or ((obra_id is null or obra_id in (select public.mis_obras())) and informe_id in (select public.mis_informes(false))));
drop policy if exists "gestionar tareas" on public.tareas;
create policy "gestionar tareas" on public.tareas for all to authenticated
  using ((select public.es_admin())
    or ((obra_id is null or obra_id in (select public.mis_obras_editor())) and informe_id in (select public.mis_informes(true))))
  with check ((obra_id is null or public.puede_editar(obra_id)) and public.puede_editar_informe(informe_id));

-- ---------- Fotos y audios ----------
-- <obra_id>/<informe_id>/<nombre>; sin obra, la primera carpeta es la de quien lo cargó. El permiso lo da siempre el informe:
-- así los archivos siguen funcionando, sin moverlos, cuando se le asigna la obra.
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using ((select public.es_admin()) or informe_id in (select public.mis_informes(true)))
  with check (exists (
    select 1 from informes i
    where i.id = informe_id
      and public.puede_editar_informe(i.id)
      and split_part(storage_path, '/', 2) = i.id::text
  ));
drop policy if exists "leer evidencias" on storage.objects;
create policy "leer evidencias" on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and public.puede_ver_informe(((storage.foldername(name))[2])::uuid));
drop policy if exists "subir evidencias" on storage.objects;
create policy "subir evidencias" on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and public.puede_editar_informe(((storage.foldername(name))[2])::uuid));
drop policy if exists "borrar evidencias" on storage.objects;
create policy "borrar evidencias" on storage.objects for delete to authenticated
  using (bucket_id = 'evidencias' and public.puede_editar_informe(((storage.foldername(name))[2])::uuid));

-- ---------- Asignar la obra ----------
-- Todo junto: la visita completa (sus notas), las tareas y los presupuestos que salieron de ella. Devuelve los informes asignados.
create or replace function public.asignar_obra_informe(i uuid, o uuid) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  tanda uuid;
  lista uuid[];
begin
  if not puede_editar_informe(i) then raise exception 'No tenés permiso para editar este informe.'; end if;
  if o is null or not puede_editar(o) then raise exception 'No tenés permiso para cargar en esa obra.'; end if;
  select tanda_id into tanda from informes where id = i;
  perform 1 from informes x where x.id = i or x.tanda_id = tanda for update;
  select array_agg(x.id) into lista from informes x where (x.id = i or x.tanda_id = tanda) and x.obra_id is null;
  if lista is null then raise exception 'Este informe ya tiene obra.'; end if;
  if exists (select 1 from informes x where x.id = any(lista) and x.estado = 'procesando') then
    raise exception 'La IA todavía está armando esta carga. Esperá a que termine y elegí la obra.';
  end if;
  update tandas set obra_id = o where id = tanda and obra_id is null;
  update informes set obra_id = o, updated_at = now() where id = any(lista);
  update tareas set obra_id = o where informe_id = any(lista);
  update pres_presupuestos set obra_id = o where informe_id = any(lista) and obra_id is null;
  return query select unnest(lista);
end;
$$;
revoke all on function public.asignar_obra_informe(uuid, uuid) from public, anon;
grant execute on function public.asignar_obra_informe(uuid, uuid) to authenticated;

commit;
