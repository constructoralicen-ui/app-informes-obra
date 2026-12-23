-- =============================================================
-- 027: PRESUPUESTOS — ajuste de precios igual que la macro del Excel
-- Las tareas cuyo material sale del preciario (en el Excel, las que tienen fórmula en COSTO MATERIALES) quedan
-- vinculadas: su precio es siempre la suma de consumo × (1 + desperdicio) × precio del material.
-- El ajuste de materiales se aplica al preciario y desde ahí se traslada a esas tareas, sin ajustarlas otra vez.
-- Las tareas con precio de materiales propio se ajustan directo. La mano de obra se ajusta aparte.
-- Ejecutar completo en Supabase > SQL Editor (después de 023). Se puede correr más de una vez.
-- =============================================================
begin;

alter table public.pres_ajustes add column if not exists respaldo_materiales jsonb not null default '[]'::jsonb; -- [{id, p: precio, f: fecha}]
alter table public.pres_ajustes add column if not exists materiales_afectados int not null default 0;
alter table public.pres_ajustes add column if not exists tareas_recalculadas int not null default 0;

-- ---------- Vínculo inicial ----------
-- Solo la primera vez: las tareas cuyo precio ya es el del preciario. Al subir la planilla madre se define
-- con las fórmulas del Excel.
do $$
begin
  if not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pres_tareas' and column_name = 'material_del_preciario') then
    alter table public.pres_tareas add column material_del_preciario boolean not null default false;
    update public.pres_tareas t set material_del_preciario = true
    from (
      select c.tarea_id, sum(c.consumo * (1 + c.desperdicio) * coalesce(m.precio, 0)) as costo
      from public.pres_consumos c join public.pres_materiales m on m.id = c.material_id group by c.tarea_id
    ) x
    where x.tarea_id = t.id and abs(t.precio_material - x.costo) <= greatest(1, x.costo * 0.005);
  end if;
end $$;

-- ---------- Costo de materiales de una tarea según el preciario ----------
-- Los materiales sin precio suman cero, como en el Excel. Null: la tarea no tiene materiales cargados.
create or replace function public.pres_costo_preciario(p_tarea uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select round(sum(c.consumo * (1 + c.desperdicio) * coalesce(m.precio, 0)), 2)
  from pres_consumos c join pres_materiales m on m.id = c.material_id
  where c.tarea_id = p_tarea;
$$;
revoke all on function public.pres_costo_preciario(uuid) from public, anon, authenticated;

-- ---------- Vincular con el preciario ----------
-- Vincula las tareas que tienen materiales cargados y cuyo precio coincide con el del preciario, salvo redondeos
-- (el Excel redondea con IVA y la app sin IVA). Devuelve los nombres de las que no coinciden: quedan con su precio.
create or replace function public.pres_vincular_preciario(p_tareas uuid[]) returns text[]
language plpgsql set search_path = public as $$
declare
  distintas text[];
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para editar los precios'; end if;
  with costos as (
    select t.id, t.nombre, t.precio_material as precio,
      (select sum(c.consumo * (1 + c.desperdicio) * coalesce(m.precio, 0))
        from pres_consumos c join pres_materiales m on m.id = c.material_id where c.tarea_id = t.id) as costo
    from pres_tareas t where t.id = any(p_tareas)
  ), vinculadas as (
    update pres_tareas t set material_del_preciario = true from costos c
    where t.id = c.id and not t.material_del_preciario and abs(c.precio - c.costo) <= greatest(1, c.costo * 0.005)
  )
  select array_agg(nombre order by nombre) into distintas from costos
  where costo is null and precio <> 0 or abs(precio - costo) > greatest(1, costo * 0.005);
  return coalesce(distintas, '{}');
end;
$$;
revoke all on function public.pres_vincular_preciario(uuid[]) from public, anon;
grant execute on function public.pres_vincular_preciario(uuid[]) to authenticated;

-- ---------- El precio de una tarea vinculada se calcula solo ----------
create or replace function public.pres_precio_del_preciario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  costo numeric;
begin
  if not new.material_del_preciario then return new; end if;
  -- Al cambiar la unidad, el precio ya viene convertido y después se convierten los consumos
  if new.unidad is distinct from old.unidad then return new; end if;
  costo := pres_costo_preciario(new.id);
  if costo is null then return new; end if; -- sin materiales cargados conserva su precio
  if old.material_del_preciario and new.precio_material is distinct from old.precio_material
    and new.precio_material is distinct from costo then
    new.material_del_preciario := false; -- precio puesto a mano: manda, igual que al escribir sobre la fórmula del Excel
  else
    new.precio_material := costo;
  end if;
  return new;
end;
$$;

create or replace function public.pres_recalcular_tareas(p_tareas uuid[]) returns void
language sql security definer set search_path = public as $$
  update pres_tareas set updated_at = now()
  where id = any(p_tareas) and material_del_preciario and precio_material is distinct from pres_costo_preciario(id);
$$;
revoke all on function public.pres_recalcular_tareas(uuid[]) from public, anon, authenticated;

create or replace function public.pres_al_cambiar_material() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pres_recalcular_tareas(array(
    select distinct c.tarea_id from nuevas n join viejas v on v.id = n.id join pres_consumos c on c.material_id = n.id
    where n.precio is distinct from v.precio));
  return null;
end;
$$;
drop trigger if exists pres_materiales_precio on public.pres_materiales;
create trigger pres_materiales_precio after update on public.pres_materiales
  referencing old table as viejas new table as nuevas for each statement execute function public.pres_al_cambiar_material();

create or replace function public.pres_al_cambiar_consumo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' then perform pres_recalcular_tareas(array(select distinct tarea_id from viejas)); end if;
  if tg_op <> 'DELETE' then perform pres_recalcular_tareas(array(select distinct tarea_id from nuevas)); end if;
  return null;
end;
$$;
drop trigger if exists pres_consumos_alta on public.pres_consumos;
create trigger pres_consumos_alta after insert on public.pres_consumos
  referencing new table as nuevas for each statement execute function public.pres_al_cambiar_consumo();
drop trigger if exists pres_consumos_cambio on public.pres_consumos;
create trigger pres_consumos_cambio after update on public.pres_consumos
  referencing old table as viejas new table as nuevas for each statement execute function public.pres_al_cambiar_consumo();
drop trigger if exists pres_consumos_baja on public.pres_consumos;
create trigger pres_consumos_baja after delete on public.pres_consumos
  referencing old table as viejas for each statement execute function public.pres_al_cambiar_consumo();

drop trigger if exists pres_tareas_preciario on public.pres_tareas;
create trigger pres_tareas_preciario before update on public.pres_tareas
  for each row execute function public.pres_precio_del_preciario();

-- ---------- Aplicar el ajuste ----------
create or replace function public.pres_aplicar_ajuste(p_material numeric, p_mano_obra numeric, p_obs text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  mat numeric := coalesce(p_material, 0);
  mo numeric := coalesce(p_mano_obra, 0);
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  fecha text := (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from hoy)::int]
    || '-' || extract(year from hoy)::int;
  vinculadas uuid[];
  resp jsonb;
  resp_mat jsonb := '[]'::jsonb;
  n int;
  n_mat int := 0;
  n_rec int := 0;
  nuevo bigint;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para el back de presupuestos'; end if;
  if mat = 0 and mo = 0 then raise exception 'Cargá un porcentaje de ajuste'; end if;
  -- Que nadie cambie precios en el medio, y que dos ajustes a la vez no se pisen
  lock table pres_tareas, pres_materiales, pres_consumos in share row exclusive mode;

  vinculadas := array(select t.id from pres_tareas t
    where t.material_del_preciario and exists (select 1 from pres_consumos c where c.tarea_id = t.id));

  -- Solo se guardan los precios que este ajuste toca directamente (los demás se recalculan)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'm', m, 'o', o)), '[]'::jsonb), count(*) into resp, n
  from (
    select id,
      case when mat <> 0 and precio_material <> 0 and id <> all(vinculadas) then precio_material end as m,
      case when mo <> 0 and precio_mano_obra <> 0 then precio_mano_obra end as o
    from pres_tareas where activa
  ) x where m is not null or o is not null;

  if mat <> 0 then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'p', precio, 'f', fecha_precio)), '[]'::jsonb), count(*)
      into resp_mat, n_mat from pres_materiales where precio <> 0;
    select count(*) into n_rec from pres_tareas t where t.activa and t.id = any(vinculadas) and t.precio_material <> 0;
    -- El preciario: el trigger traslada los precios nuevos a las tareas vinculadas
    update pres_materiales set precio = round(precio * (1 + mat), 2), fecha_precio = fecha, updated_at = now() where precio <> 0;
  end if;

  update pres_tareas t set
    precio_material = case when r->>'m' is null then t.precio_material else round(t.precio_material * (1 + mat), 2) end,
    precio_mano_obra = case when r->>'o' is null then t.precio_mano_obra else round(t.precio_mano_obra * (1 + mo), 2) end,
    updated_at = now()
  from jsonb_array_elements(resp) r
  where t.id = (r->>'id')::uuid;

  insert into pres_ajustes (autor_id, pct_material, pct_mano_obra, tareas_afectadas, materiales_afectados, tareas_recalculadas,
    observaciones, respaldo, respaldo_materiales)
  values (auth.uid(), mat, mo, n, n_mat, n_rec, nullif(trim(p_obs), ''), resp, resp_mat)
  returning id into nuevo;
  return nuevo;
end;
$$;

-- ---------- Deshacer el último ajuste ----------
create or replace function public.pres_deshacer_ajuste(p_id bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ultimo bigint;
  a pres_ajustes;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para el back de presupuestos'; end if;
  lock table pres_tareas, pres_materiales, pres_consumos in share row exclusive mode;
  select id into ultimo from pres_ajustes where estado = 'aplicado' order by id desc limit 1;
  if ultimo is null or ultimo <> p_id then
    raise exception 'Solo se puede deshacer el último ajuste aplicado';
  end if;
  select * into a from pres_ajustes where id = p_id;
  update pres_materiales m set precio = (r->>'p')::numeric, fecha_precio = r->>'f', updated_at = now()
  from jsonb_array_elements(a.respaldo_materiales) r
  where m.id = (r->>'id')::uuid;
  update pres_tareas t set
    -- Una tarea vinculada ya volvió con el preciario
    precio_material = case when t.material_del_preciario then t.precio_material else coalesce((r->>'m')::numeric, t.precio_material) end,
    precio_mano_obra = coalesce((r->>'o')::numeric, t.precio_mano_obra),
    updated_at = now()
  from jsonb_array_elements(a.respaldo) r
  where t.id = (r->>'id')::uuid;
  update pres_ajustes set estado = 'deshecho', deshecho_at = now() where id = p_id;
end;
$$;

revoke all on function public.pres_aplicar_ajuste(numeric, numeric, text) from public, anon;
revoke all on function public.pres_deshacer_ajuste(bigint) from public, anon;
grant execute on function public.pres_aplicar_ajuste(numeric, numeric, text) to authenticated;
grant execute on function public.pres_deshacer_ajuste(bigint) to authenticated;

-- ---------- Cambiar un material (igual que en 023, y convierte también el respaldo del ajuste) ----------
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
    -- El precio guardado para deshacer un ajuste también pasa a la unidad nueva
    update pres_ajustes a set respaldo_materiales = (
      select jsonb_agg(case when e->>'id' = p_id::text
        then e || jsonb_build_object('p', round((e->>'p')::numeric / f, 2)) else e end order by n)
      from jsonb_array_elements(a.respaldo_materiales) with ordinality x(e, n))
    where a.estado = 'aplicado' and a.respaldo_materiales @> jsonb_build_array(jsonb_build_object('id', p_id));
    update pres_materiales_alias set factor = factor * f where material_id = p_id;
    if exists (select 1 from pres_consumos where material_id = p_id and consumo > 0 and round(consumo * f, 4) = 0) then
      raise exception 'Con esa equivalencia algún consumo de material queda en cero. Revisala.';
    end if;
    update pres_consumos set consumo = consumo * f where material_id = p_id;
  end if;
end;
$$;

commit;
