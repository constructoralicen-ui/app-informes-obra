-- =============================================================
-- 023: PRESUPUESTOS — editar rubro y unidad de tareas y materiales desde cualquier pantalla
-- El cambio queda en la base. Si además se indica una equivalencia (1 unidad anterior = N nuevas), se
-- convierten precios y consumos. Recuerda qué decía el Excel antes del cambio, para que al volver a subir
-- una planilla que todavía trae el dato anterior no se deshaga.
-- Ejecutar completo en Supabase > SQL Editor (después de 021). Se puede correr más de una vez.
-- =============================================================
begin;

-- Lo que decía el Excel antes de editarlo en la app. Vacío: no se editó, o el Excel ya trae el cambio.
-- Van sin clave foránea a propósito: con dos hacia la misma tabla, Supabase no sabe cuál usar en las consultas
-- que traen el rubro junto con la tarea o el material, y esas pantallas dejan de andar.
alter table public.pres_tareas add column if not exists rubro_excel_id uuid;
alter table public.pres_tareas add column if not exists unidad_excel text;
alter table public.pres_materiales add column if not exists rubro_excel_id uuid;
-- (La unidad anterior de los materiales ya la guarda pres_materiales_alias, de la 014)

-- ---------- Unidades que tuvo cada tarea ----------
-- Sirven para el Excel y para calcular los materiales de los presupuestos guardados con la unidad anterior.
create table if not exists public.pres_tareas_unidades (
  tarea_id uuid not null references public.pres_tareas(id) on delete cascade,
  unidad text not null,
  factor numeric not null default 1 check (factor > 0), -- 1 unidad anterior = factor unidades de las actuales
  primary key (tarea_id, unidad)
);
alter table public.pres_tareas_unidades enable row level security;
drop policy if exists "ver pres_tareas_unidades" on public.pres_tareas_unidades;
create policy "ver pres_tareas_unidades" on public.pres_tareas_unidades for select to authenticated
  using (exists (select 1 from public.pres_tareas t where t.id = tarea_id)); -- quien ve la tarea (no depende de la 020)
drop policy if exists "admin edita pres_tareas_unidades" on public.pres_tareas_unidades;
create policy "admin edita pres_tareas_unidades" on public.pres_tareas_unidades for all to authenticated
  using (public.pres_es_admin()) with check (public.pres_es_admin());
grant select, insert, update, delete on public.pres_tareas_unidades to authenticated;

-- ---------- Cambiar una tarea ----------
create or replace function public.pres_cambiar_tarea(p_id uuid, p_rubro uuid, p_unidad text, p_factor numeric default 1)
returns void
language plpgsql set search_path = public as $$
declare
  t pres_tareas;
  u text := upper(trim(p_unidad));
  f numeric := coalesce(p_factor, 1);
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para editar los precios'; end if;
  select * into t from pres_tareas where id = p_id for update;
  if t.id is null then raise exception 'No encontré la tarea'; end if;
  if p_rubro is null or coalesce(u, '') = '' then raise exception 'La tarea necesita rubro y unidad'; end if;
  if f <= 0 then raise exception 'La equivalencia tiene que ser mayor que cero'; end if;
  if u = upper(t.unidad) then f := 1; end if;

  update pres_tareas set
    rubro_id = p_rubro,
    unidad = u,
    precio_material = round(t.precio_material / f, 2),
    precio_mano_obra = round(t.precio_mano_obra / f, 2),
    -- En el rubro nuevo va al final y sin el subtítulo del anterior
    subtitulo = case when p_rubro = t.rubro_id then t.subtitulo end,
    orden = case when p_rubro = t.rubro_id then t.orden
      else (select coalesce(max(orden), -1) + 1 from pres_tareas where rubro_id = p_rubro) end,
    rubro_excel_id = case
      when p_rubro = t.rubro_id then t.rubro_excel_id
      when p_rubro = coalesce(t.rubro_excel_id, t.rubro_id) then null
      else coalesce(t.rubro_excel_id, t.rubro_id) end,
    unidad_excel = case
      when u = upper(t.unidad) then t.unidad_excel
      when u = upper(coalesce(t.unidad_excel, t.unidad)) then null
      else upper(coalesce(t.unidad_excel, t.unidad)) end,
    updated_at = now()
  where id = p_id;

  if u <> upper(t.unidad) then
    delete from pres_tareas_unidades where tarea_id = p_id and unidad = u;
    update pres_tareas_unidades set factor = factor * f where tarea_id = p_id;
    insert into pres_tareas_unidades (tarea_id, unidad, factor) values (p_id, upper(t.unidad), f)
    on conflict (tarea_id, unidad) do update set factor = excluded.factor;
  end if;

  if f <> 1 then
    if exists (select 1 from pres_consumos where tarea_id = p_id and consumo > 0 and round(consumo / f, 4) = 0) then
      raise exception 'Con esa equivalencia algún consumo de material queda en cero. Revisala.';
    end if;
    update pres_consumos set consumo = consumo / f where tarea_id = p_id;
    -- Los precios guardados para deshacer un ajuste también pasan a la unidad nueva
    update pres_ajustes a set respaldo = (
      select jsonb_agg(case when e->>'id' = p_id::text
        then e || jsonb_build_object('m', round((e->>'m')::numeric / f, 2), 'o', round((e->>'o')::numeric / f, 2))
        else e end order by n)
      from jsonb_array_elements(a.respaldo) with ordinality x(e, n))
    where a.estado = 'aplicado' and a.respaldo @> jsonb_build_array(jsonb_build_object('id', p_id));
  end if;
end;
$$;

-- ---------- Cambiar un material ----------
-- El código se renueva solo al pasar a otro rubro (trigger de la 021) y el nombre y la unidad anteriores
-- quedan en pres_materiales_alias (trigger de la 014).
create or replace function public.pres_cambiar_material(p_id uuid, p_nombre text, p_rubro uuid, p_unidad text, p_factor numeric default 1)
returns void
language plpgsql set search_path = public as $$
declare
  m pres_materiales;
  u text := upper(trim(p_unidad));
  f numeric := coalesce(p_factor, 1);
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para editar los precios'; end if;
  select * into m from pres_materiales where id = p_id for update;
  if m.id is null then raise exception 'No encontré el material'; end if;
  if u is null then u := upper(m.unidad); end if; -- sin unidad: queda la que tiene
  if coalesce(trim(p_nombre), '') = '' or u = '' then raise exception 'El material necesita nombre y unidad'; end if;
  if f <= 0 then raise exception 'La equivalencia tiene que ser mayor que cero'; end if;
  if u = upper(m.unidad) then f := 1; end if;

  update pres_materiales set
    nombre = trim(p_nombre),
    unidad = u,
    rubro_id = p_rubro,
    precio = round(m.precio / f, 2),
    rubro_excel_id = case
      when p_rubro is not distinct from m.rubro_id then m.rubro_excel_id
      when p_rubro is not distinct from coalesce(m.rubro_excel_id, m.rubro_id) then null
      else coalesce(m.rubro_excel_id, m.rubro_id) end,
    updated_at = now()
  where id = p_id;

  if f <> 1 then
    update pres_materiales_alias set factor = factor * f where material_id = p_id;
    if exists (select 1 from pres_consumos where material_id = p_id and consumo > 0 and round(consumo * f, 4) = 0) then
      raise exception 'Con esa equivalencia algún consumo de material queda en cero. Revisala.';
    end if;
    update pres_consumos set consumo = consumo * f where material_id = p_id;
  end if;
end;
$$;

revoke all on function public.pres_cambiar_tarea(uuid, uuid, text, numeric) from public, anon;
revoke all on function public.pres_cambiar_material(uuid, text, uuid, text, numeric) from public, anon;
grant execute on function public.pres_cambiar_tarea(uuid, uuid, text, numeric) to authenticated;
grant execute on function public.pres_cambiar_material(uuid, text, uuid, text, numeric) to authenticated;

commit;
