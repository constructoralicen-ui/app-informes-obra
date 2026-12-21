-- =============================================================
-- 013: PRESUPUESTOS — permiso para el back y edición de tareas propuestas
-- 1) El administrador puede habilitar a otros usuarios a usar el back de presupuestos
--    (sin hacerlos administradores de la app).
-- 2) Quien propuso una tarea nueva la puede corregir mientras está pendiente.
-- Ejecutar completo en Supabase > SQL Editor (después de 012). Se puede correr más de una vez.
-- =============================================================

-- Solo el administrador edita perfiles (política "admin edita perfiles"), así que nadie se lo da a sí mismo.
alter table public.profiles add column if not exists pres_admin boolean not null default false;

create or replace function public.pres_es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and (rol = 'admin' or pres_admin));
$$;
revoke all on function public.pres_es_admin() from public, anon;
grant execute on function public.pres_es_admin() to authenticated;

-- ---------- Tablas del back ----------
do $$
declare t text;
begin
  foreach t in array array['pres_rubros', 'pres_tareas', 'pres_materiales', 'pres_consumos'] loop
    execute format('drop policy if exists "admin edita %1$s" on public.%1$I', t);
    execute format('create policy "admin edita %1$s" on public.%1$I for all to authenticated using (public.pres_es_admin()) with check (public.pres_es_admin())', t);
  end loop;
  foreach t in array array['pres_ajustes', 'pres_indicadores', 'pres_importaciones'] loop
    execute format('drop policy if exists "admin %1$s" on public.%1$I', t);
    execute format('create policy "admin %1$s" on public.%1$I for all to authenticated using (public.pres_es_admin()) with check (public.pres_es_admin())', t);
  end loop;
end $$;

-- ---------- Tareas nuevas ----------
drop policy if exists "ver tareas nuevas" on public.pres_tareas_nuevas;
create policy "ver tareas nuevas" on public.pres_tareas_nuevas for select to authenticated
  using (autor_id = auth.uid() or public.pres_es_admin());
drop policy if exists "admin resuelve tareas nuevas" on public.pres_tareas_nuevas;
create policy "admin resuelve tareas nuevas" on public.pres_tareas_nuevas for all to authenticated
  using (public.pres_es_admin()) with check (public.pres_es_admin());
drop policy if exists "corregir tarea propuesta" on public.pres_tareas_nuevas;
create policy "corregir tarea propuesta" on public.pres_tareas_nuevas for update to authenticated
  using (autor_id = auth.uid() and estado = 'pendiente')
  with check (autor_id = auth.uid() and estado = 'pendiente');

-- ---------- Ajustes de precios (igual que en 010, con el permiso nuevo) ----------
create or replace function public.pres_aplicar_ajuste(p_material numeric, p_mano_obra numeric, p_obs text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  nuevo bigint;
  resp jsonb;
  n int;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para el back de presupuestos'; end if;
  if coalesce(p_material, 0) = 0 and coalesce(p_mano_obra, 0) = 0 then
    raise exception 'Cargá un porcentaje de ajuste';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'm', precio_material, 'o', precio_mano_obra)), '[]'::jsonb), count(*)
    into resp, n
    from pres_tareas where activa;
  update pres_tareas set
    precio_material = round(precio_material * (1 + coalesce(p_material, 0)), 2),
    precio_mano_obra = round(precio_mano_obra * (1 + coalesce(p_mano_obra, 0)), 2),
    updated_at = now()
  where activa;
  insert into pres_ajustes (autor_id, pct_material, pct_mano_obra, tareas_afectadas, observaciones, respaldo)
  values (auth.uid(), coalesce(p_material, 0), coalesce(p_mano_obra, 0), n, nullif(trim(p_obs), ''), resp)
  returning id into nuevo;
  return nuevo;
end;
$$;

-- Solo se puede deshacer el último ajuste aplicado (los anteriores quedan debajo de él).
create or replace function public.pres_deshacer_ajuste(p_id bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ultimo bigint;
  resp jsonb;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para el back de presupuestos'; end if;
  select id into ultimo from pres_ajustes where estado = 'aplicado' order by id desc limit 1;
  if ultimo is null or ultimo <> p_id then
    raise exception 'Solo se puede deshacer el último ajuste aplicado';
  end if;
  select respaldo into resp from pres_ajustes where id = p_id;
  update pres_tareas t set
    precio_material = (r->>'m')::numeric,
    precio_mano_obra = (r->>'o')::numeric,
    updated_at = now()
  from jsonb_array_elements(resp) r
  where t.id = (r->>'id')::uuid;
  update pres_ajustes set estado = 'deshecho', deshecho_at = now() where id = p_id;
end;
$$;
