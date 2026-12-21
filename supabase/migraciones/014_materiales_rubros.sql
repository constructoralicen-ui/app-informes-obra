-- =============================================================
-- 014: PRESUPUESTOS — materiales por rubro de compra, códigos y nombres anteriores
-- Agrupa el preciario por rubro/distribuidor, codifica cada material (COR-001, SAN-001…) y recuerda
-- los nombres que tuvo un material, para reconocerlo al volver a subir un Excel viejo.
-- Ejecutar completo en Supabase > SQL Editor (después de 012). Se puede ejecutar más de una vez.
-- =============================================================

-- El permiso del back de presupuestos lo define la 013. Si todavía no se ejecutó, por ahora vale el de administrador.
do $$
begin
  if to_regprocedure('public.pres_es_admin()') is null then
    execute 'create function public.pres_es_admin() returns boolean language sql stable security definer
      set search_path = public as ''select public.es_admin()''';
    execute 'revoke all on function public.pres_es_admin() from public, anon';
    execute 'grant execute on function public.pres_es_admin() to authenticated';
  end if;
end $$;

-- ---------- Rubros de compra (tipo de proveedor) ----------
create table if not exists public.pres_rubros_materiales (
  id uuid primary key default gen_random_uuid(),
  prefijo text not null unique check (prefijo ~ '^[A-Z]{3}$'), -- con esto empieza el código de sus materiales
  nombre text not null,
  orden int not null default 0,
  created_at timestamptz not null default now()
);

insert into public.pres_rubros_materiales (prefijo, nombre, orden) values
  ('COR', 'Corralón', 1),
  ('HOR', 'Hormigonera', 2),
  ('PER', 'Hierros y perfiles', 3),
  ('MAD', 'Maderera', 4),
  ('FER', 'Ferretería', 5),
  ('SAN', 'Sanitarios y gas', 6),
  ('ELE', 'Electricidad e iluminación', 7),
  ('CAL', 'Calefacción y aire acondicionado', 8),
  ('SEC', 'Construcción en seco', 9),
  ('PIN', 'Pinturería', 10),
  ('PIS', 'Pisos y revestimientos', 11),
  ('IMP', 'Impermeabilización y aislaciones', 12),
  ('TEC', 'Techos y zinguería', 13),
  ('ABE', 'Aberturas, vidrios y herrajes', 14),
  ('INC', 'Incendio y seguridad', 15),
  ('VAR', 'Varios', 99)
on conflict (prefijo) do nothing;

alter table public.pres_materiales
  add column if not exists rubro_id uuid references public.pres_rubros_materiales(id) on delete restrict;
create index if not exists pres_materiales_rubro_idx on public.pres_materiales (rubro_id);

-- ---------- Nombres anteriores ----------
create table if not exists public.pres_materiales_alias (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.pres_materiales(id) on delete cascade,
  nombre text not null,
  unidad text not null,
  factor numeric(14, 6) not null default 1 check (factor > 0), -- 1 unidad anterior = factor unidades del material actual
  created_at timestamptz not null default now()
);
create unique index if not exists pres_materiales_alias_uq on public.pres_materiales_alias (lower(nombre), upper(unidad));

-- ---------- Permisos ----------
alter table public.pres_rubros_materiales enable row level security;
alter table public.pres_materiales_alias enable row level security;
drop policy if exists "ver pres_rubros_materiales" on public.pres_rubros_materiales;
create policy "ver pres_rubros_materiales" on public.pres_rubros_materiales for select to authenticated using (true);
drop policy if exists "admin edita pres_rubros_materiales" on public.pres_rubros_materiales;
create policy "admin edita pres_rubros_materiales" on public.pres_rubros_materiales for all to authenticated
  using (public.pres_es_admin()) with check (public.pres_es_admin());
drop policy if exists "admin pres_materiales_alias" on public.pres_materiales_alias;
create policy "admin pres_materiales_alias" on public.pres_materiales_alias for all to authenticated
  using (public.pres_es_admin()) with check (public.pres_es_admin());
grant select, insert, update, delete on public.pres_rubros_materiales to authenticated;
grant select, insert, update, delete on public.pres_materiales_alias to authenticated;

-- ---------- Código automático ----------
-- El código es prefijo del rubro + número correlativo. No cambia al editar el material;
-- solo se genera uno nuevo si el material pasa a otro rubro.
create or replace function public.pres_codigo_material() returns trigger
language plpgsql set search_path = public as $$
declare
  pre text;
begin
  if new.rubro_id is null then return new; end if;
  select prefijo into pre from pres_rubros_materiales where id = new.rubro_id;
  if tg_op = 'UPDATE' and old.rubro_id = new.rubro_id and old.codigo ~ ('^' || pre || '-\d+$') then
    new.codigo := old.codigo;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('pres_codigo_material'));
  select pre || '-' || lpad((coalesce(max(substring(codigo from 5)::int), 0) + 1)::text, 3, '0')
    into new.codigo
    from pres_materiales
    where codigo ~ ('^' || pre || '-\d{1,6}$') and id <> new.id;
  return new;
end;
$$;
drop trigger if exists pres_materiales_codigo on public.pres_materiales;
create trigger pres_materiales_codigo before insert or update of rubro_id, codigo on public.pres_materiales
  for each row execute function public.pres_codigo_material();

-- ---------- Recordar el nombre anterior al renombrar ----------
create or replace function public.pres_recordar_nombre_material() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Un nombre en uso manda sobre un nombre anterior igual
  delete from pres_materiales_alias where lower(nombre) = lower(new.nombre) and upper(unidad) = upper(new.unidad);
  if tg_op = 'UPDATE' and (lower(old.nombre) <> lower(new.nombre) or upper(old.unidad) <> upper(new.unidad)) then
    insert into pres_materiales_alias (material_id, nombre, unidad) values (new.id, old.nombre, old.unidad)
    on conflict (lower(nombre), upper(unidad)) do update set material_id = excluded.material_id, factor = 1;
  end if;
  return null;
end;
$$;
drop trigger if exists pres_materiales_nombre on public.pres_materiales;
create trigger pres_materiales_nombre after insert or update of nombre, unidad on public.pres_materiales
  for each row execute function public.pres_recordar_nombre_material();

-- ---------- Agrupar varios materiales de una vez ----------
-- p: [{"id": "<material>", "rubro_id": "<rubro>"}], en el orden en que se quieren numerar.
create or replace function public.pres_asignar_rubros(p jsonb) returns int
language plpgsql set search_path = public as $$
declare
  fila jsonb;
  n int := 0;
begin
  if not public.pres_es_admin() then raise exception 'Solo administradores'; end if;
  for fila in select value from jsonb_array_elements(p) with ordinality order by ordinality loop
    update pres_materiales set rubro_id = (fila->>'rubro_id')::uuid, updated_at = updated_at where id = (fila->>'id')::uuid;
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;

-- ---------- Combinar dos materiales repetidos ----------
-- Las tareas que usan p_origen pasan a usar p_destino y p_origen se borra.
-- p_factor: cuántas unidades de p_destino equivalen a 1 unidad de p_origen (1 si tienen la misma unidad).
create or replace function public.pres_combinar_materiales(p_origen uuid, p_destino uuid, p_factor numeric default 1)
returns int
language plpgsql set search_path = public as $$
declare
  o pres_materiales;
  d pres_materiales;
  n int;
begin
  if not public.pres_es_admin() then raise exception 'Solo administradores'; end if;
  if p_origen = p_destino then raise exception 'Elegí dos materiales distintos'; end if;
  if coalesce(p_factor, 0) <= 0 then raise exception 'La equivalencia tiene que ser mayor que cero'; end if;
  select * into o from pres_materiales where id = p_origen for update;
  select * into d from pres_materiales where id = p_destino for update;
  if o.id is null or d.id is null then raise exception 'No encontré los materiales a combinar'; end if;
  select count(*) into n from pres_consumos where material_id = p_origen;

  -- Tareas que ya tenían los dos: se suma en una sola línea, sin cambiar el total que se compra
  update pres_consumos c set
    desperdicio = case when c.consumo + x.consumo * p_factor = 0 then c.desperdicio
      else (c.consumo * (1 + c.desperdicio) + x.consumo * p_factor * (1 + x.desperdicio)) / (c.consumo + x.consumo * p_factor) - 1 end,
    consumo = c.consumo + x.consumo * p_factor
  from pres_consumos x
  where x.material_id = p_origen and c.material_id = p_destino and c.tarea_id = x.tarea_id;
  delete from pres_consumos x where x.material_id = p_origen
    and exists (select 1 from pres_consumos c where c.tarea_id = x.tarea_id and c.material_id = p_destino);
  update pres_consumos set material_id = p_destino, consumo = consumo * p_factor where material_id = p_origen;

  if (d.precio is null and o.precio is not null) or (d.proveedor is null and o.proveedor is not null) then
    update pres_materiales set
      precio = coalesce(d.precio, round(o.precio / p_factor, 2)),
      proveedor = coalesce(d.proveedor, o.proveedor),
      updated_at = now()
    where id = p_destino;
  end if;

  update pres_materiales_alias set material_id = p_destino, factor = factor * p_factor where material_id = p_origen;
  delete from pres_materiales where id = p_origen;
  insert into pres_materiales_alias (material_id, nombre, unidad, factor) values (p_destino, o.nombre, o.unidad, p_factor)
  on conflict (lower(nombre), upper(unidad)) do update set material_id = excluded.material_id, factor = excluded.factor;
  return n;
end;
$$;

-- ---------- Eliminar un material (y sacarlo de las tareas que lo usan) ----------
create or replace function public.pres_eliminar_material(p_id uuid) returns int
language plpgsql set search_path = public as $$
declare
  n int;
begin
  if not public.pres_es_admin() then raise exception 'Solo administradores'; end if;
  delete from pres_consumos where material_id = p_id;
  get diagnostics n = row_count;
  delete from pres_materiales where id = p_id;
  return n;
end;
$$;

revoke all on function public.pres_asignar_rubros(jsonb) from public, anon;
revoke all on function public.pres_combinar_materiales(uuid, uuid, numeric) from public, anon;
revoke all on function public.pres_eliminar_material(uuid) from public, anon;
grant execute on function public.pres_asignar_rubros(jsonb) to authenticated;
grant execute on function public.pres_combinar_materiales(uuid, uuid, numeric) to authenticated;
grant execute on function public.pres_eliminar_material(uuid) to authenticated;
