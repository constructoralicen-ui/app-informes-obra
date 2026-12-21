-- =============================================================
-- 018: AGILIZAR — los mismos permisos, calculados de una sola vez
-- Hasta ahora la base volvía a averiguar "¿es admin?, ¿es de esta obra?" por cada fila que leía.
-- Con esto lo averigua una vez por consulta. No cambia quién ve o edita cada cosa ni toca los datos.
-- Ejecutar completo en Supabase > SQL Editor (después de 013). Se puede correr más de una vez.
-- =============================================================
begin;

-- Obras del usuario actual (como miembro y como editor) y presupuestos que puede ver y editar
create or replace function public.mis_obras() returns setof uuid
language sql stable security definer set search_path = public as $$
  select obra_id from obra_miembros where user_id = auth.uid();
$$;
create or replace function public.mis_obras_editor() returns setof uuid
language sql stable security definer set search_path = public as $$
  select obra_id from obra_miembros where user_id = auth.uid() and permiso = 'editor';
$$;
create or replace function public.pres_mis_visibles() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from pres_presupuestos where autor_id = auth.uid() or obra_id in (select mis_obras());
$$;
create or replace function public.pres_mis_editables() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from pres_presupuestos where autor_id = auth.uid() or obra_id in (select mis_obras_editor());
$$;
revoke all on function public.mis_obras(), public.mis_obras_editor(), public.pres_mis_visibles(), public.pres_mis_editables() from public, anon;
grant execute on function public.mis_obras(), public.mis_obras_editor(), public.pres_mis_visibles(), public.pres_mis_editables() to authenticated;

-- ---------- Índices ----------
create index if not exists obra_miembros_user_idx on public.obra_miembros (user_id, obra_id);
create index if not exists tareas_obra_idx on public.tareas (obra_id);
create index if not exists tareas_clickup_idx on public.tareas (clickup_task_id) where clickup_task_id is not null;
create index if not exists informes_clickup_idx on public.informes (clickup_task_id) where clickup_task_id is not null;

-- ---------- Perfiles, obras y miembros ----------
drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or rol = 'admin' or (select public.es_admin()) or public.comparte_obra(id));
drop policy if exists "admin edita perfiles" on public.profiles;
create policy "admin edita perfiles" on public.profiles for all to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

drop policy if exists "ver obras" on public.obras;
create policy "ver obras" on public.obras for select to authenticated
  using ((select public.es_admin()) or id in (select public.mis_obras()));
drop policy if exists "admin gestiona obras" on public.obras;
create policy "admin gestiona obras" on public.obras for all to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

drop policy if exists "ver miembros" on public.obra_miembros;
create policy "ver miembros" on public.obra_miembros for select to authenticated
  using ((select public.es_admin()) or obra_id in (select public.mis_obras()));
drop policy if exists "admin gestiona miembros" on public.obra_miembros;
create policy "admin gestiona miembros" on public.obra_miembros for all to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

-- ---------- Informes, archivos, tareas y tandas ----------
drop policy if exists "ver informes" on public.informes;
create policy "ver informes" on public.informes for select to authenticated
  using ((select public.es_admin()) or obra_id in (select public.mis_obras()));
drop policy if exists "borrar informes" on public.informes;
create policy "borrar informes" on public.informes for delete to authenticated
  using ((select public.es_admin()) or autor_id = (select auth.uid()));

drop policy if exists "ver archivos" on public.archivos;
create policy "ver archivos" on public.archivos for select to authenticated
  using ((select public.es_admin()) or informe_id in (
    select i.id from informes i where i.obra_id in (select public.mis_obras())));
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using ((select public.es_admin()) or informe_id in (
    select i.id from informes i where i.obra_id in (select public.mis_obras_editor())))
  with check (exists (
    select 1 from informes i
    where i.id = informe_id
      and public.puede_editar(i.obra_id)
      and storage_path like i.obra_id::text || '/' || i.id::text || '/%'
  ));

drop policy if exists "ver tareas" on public.tareas;
create policy "ver tareas" on public.tareas for select to authenticated
  using ((select public.es_admin()) or obra_id in (select public.mis_obras()));
drop policy if exists "gestionar tareas" on public.tareas;
create policy "gestionar tareas" on public.tareas for all to authenticated
  using ((select public.es_admin()) or obra_id in (select public.mis_obras_editor()))
  with check (public.puede_editar(obra_id));

drop policy if exists "ver tandas" on public.tandas;
create policy "ver tandas" on public.tandas for select to authenticated
  using ((select public.es_admin()) or obra_id in (select public.mis_obras()));

-- ---------- Presupuestos ----------
drop policy if exists "ver presupuestos" on public.pres_presupuestos;
create policy "ver presupuestos" on public.pres_presupuestos for select to authenticated
  using (autor_id = (select auth.uid()) or (select public.es_admin()) or obra_id in (select public.mis_obras()));

drop policy if exists "ver items" on public.pres_items;
create policy "ver items" on public.pres_items for select to authenticated
  using ((select public.es_admin()) or presupuesto_id in (select public.pres_mis_visibles()));
drop policy if exists "editar items" on public.pres_items;
create policy "editar items" on public.pres_items for all to authenticated
  using ((select public.es_admin()) or presupuesto_id in (select public.pres_mis_editables()))
  with check (public.pres_puede_editar(presupuesto_id));

commit;
