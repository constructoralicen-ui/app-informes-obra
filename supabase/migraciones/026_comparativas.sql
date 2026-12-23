-- =============================================================
-- 026: COMPARATIVAS de presupuestos de proveedores, dentro de cada obra
-- Cada comparativa tiene sus tareas y varios proveedores con precio unitario y condiciones. El último
-- proveedor es siempre "Precios Licen", con los precios de referencia. Las comparativas guardadas son la
-- memoria de precios de las siguientes.
-- Usan el sector Presupuestos (los mismos permisos que los presupuestos de la obra).
-- Ejecutar completo en Supabase > SQL Editor (después de 020). Se puede correr más de una vez.
-- =============================================================
begin;

create table if not exists public.comp_comparativas (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid default auth.uid() references public.profiles(id) on delete set null,
  obra_id uuid references public.obras(id) on delete set null,
  nombre text not null,
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  -- [{id, nombre, licen, iva, tipo_factura, anticipo, forma_pago, tiempo_trabajo, tiempo_inicio, flete, dolar, bonificacion}]
  proveedores jsonb not null default '[]'::jsonb,
  ganador_id text,                 -- id de uno de los proveedores
  observaciones text,
  estado text not null default 'borrador' check (estado in ('borrador', 'finalizada')),
  finalizada_at timestamptz,
  clickup_task_id text,            -- tarea "PRESUPUESTO …" que agrupa a las demás
  clickup_url text,
  clickup_enviando_at timestamptz, -- evita que dos envíos a la vez dupliquen tareas
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists comp_comparativas_obra_idx on public.comp_comparativas (obra_id, fecha desc);

create table if not exists public.comp_tareas (
  id uuid primary key default gen_random_uuid(),
  comparativa_id uuid not null references public.comp_comparativas(id) on delete cascade,
  orden int not null default 0,
  nombre text not null default '',
  nombre_original text,            -- como la escribió el usuario, si después se mejoró la redacción
  unidad text,
  cantidad numeric(14, 3),
  rubro text,
  subobra text,
  precios jsonb not null default '{}'::jsonb, -- {id del proveedor: precio unitario sin IVA}
  origen_licen text,               -- de dónde salió el precio de "Precios Licen"
  tarea_id uuid references public.pres_tareas(id) on delete set null,         -- tarea de la lista madre
  material_id uuid references public.pres_materiales(id) on delete set null,  -- o material del preciario
  tarea_nueva_id uuid references public.pres_tareas_nuevas(id) on delete set null,
  clickup_task_id text,
  clickup_url text
);
create index if not exists comp_tareas_comparativa_idx on public.comp_tareas (comparativa_id, orden);

-- Contratistas y proveedores de las comparativas que no están en ClickUp, para resolver en Tareas Nuevas
create table if not exists public.comp_altas_clickup (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tipo text not null check (tipo in ('contratista', 'proveedor')),
  nombre text not null,
  clave text not null,             -- nombre normalizado, para no repetir
  parecido text,                   -- el nombre más parecido que ya hay en ClickUp
  comparado boolean not null default false, -- false: todavía no se pudo comparar con ClickUp
  comparativa_id uuid references public.comp_comparativas(id) on delete set null,
  obra_id uuid references public.obras(id) on delete set null,
  autor_id uuid references public.profiles(id) on delete set null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'agregado', 'descartado')),
  clickup_url text,
  resuelta_at timestamptz
);
create unique index if not exists comp_altas_pendiente_uq on public.comp_altas_clickup (tipo, clave) where estado = 'pendiente';

-- ---------- Permisos ----------
create or replace function public.comp_puede_ver(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (mi_acceso('presupuestos') <> 'ninguno' and exists (
    select 1 from comp_comparativas x where x.id = c and (x.autor_id = auth.uid() or public.es_miembro(x.obra_id))
  ));
$$;
create or replace function public.comp_puede_editar(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (mi_acceso('presupuestos') = 'edicion' and exists (
    select 1 from comp_comparativas x where x.id = c and (x.autor_id = auth.uid() or public.puede_editar(x.obra_id))
  ));
$$;

alter table public.comp_comparativas enable row level security;
alter table public.comp_tareas enable row level security;
alter table public.comp_altas_clickup enable row level security;

drop policy if exists "ver comparativas" on public.comp_comparativas;
create policy "ver comparativas" on public.comp_comparativas for select to authenticated
  using ((select public.es_admin())
    or ((select public.mi_acceso('presupuestos')) <> 'ninguno'
      and (autor_id = (select auth.uid()) or obra_id in (select public.mis_obras()))));
drop policy if exists "crear comparativas" on public.comp_comparativas;
create policy "crear comparativas" on public.comp_comparativas for insert to authenticated
  with check (autor_id = auth.uid() and (select public.mi_acceso('presupuestos')) = 'edicion' and public.puede_editar(obra_id));
drop policy if exists "editar comparativas" on public.comp_comparativas;
create policy "editar comparativas" on public.comp_comparativas for update to authenticated
  using (public.comp_puede_editar(id)) with check (obra_id is null or public.es_miembro(obra_id));
drop policy if exists "borrar comparativas" on public.comp_comparativas;
create policy "borrar comparativas" on public.comp_comparativas for delete to authenticated
  using ((select public.es_admin())
    or (autor_id = (select auth.uid()) and (select public.mi_acceso('presupuestos')) = 'edicion'));

drop policy if exists "ver tareas de comparativas" on public.comp_tareas;
create policy "ver tareas de comparativas" on public.comp_tareas for select to authenticated
  using (public.comp_puede_ver(comparativa_id));
drop policy if exists "editar tareas de comparativas" on public.comp_tareas;
create policy "editar tareas de comparativas" on public.comp_tareas for all to authenticated
  using (public.comp_puede_editar(comparativa_id)) with check (public.comp_puede_editar(comparativa_id));

-- Las carga el servidor al finalizar una comparativa; las resuelve quien usa el back de presupuestos
drop policy if exists "resolver altas de clickup" on public.comp_altas_clickup;
create policy "resolver altas de clickup" on public.comp_altas_clickup for all to authenticated
  using ((select public.pres_es_admin())) with check ((select public.pres_es_admin()));

grant select, insert, update, delete on public.comp_comparativas, public.comp_tareas, public.comp_altas_clickup to authenticated;
grant all on public.comp_comparativas, public.comp_tareas, public.comp_altas_clickup to service_role;

-- ---------- Guardar ----------
-- Todo junto o nada: datos, proveedores y tareas. Las tareas que siguen conservan su envío a ClickUp.
create or replace function public.comp_guardar(p_id uuid, p_datos jsonb, p_tareas jsonb) returns void
language plpgsql set search_path = public as $$
begin
  update comp_comparativas set
    nombre = coalesce(nullif(trim(p_datos->>'nombre'), ''), 'Comparativa'),
    fecha = coalesce(nullif(p_datos->>'fecha', '')::date, fecha),
    proveedores = p_datos->'proveedores',
    ganador_id = nullif(p_datos->>'ganador_id', ''),
    observaciones = nullif(trim(p_datos->>'observaciones'), ''),
    updated_at = now()
  where id = p_id and estado = 'borrador';
  if not found then raise exception 'La comparativa está finalizada o no tenés permiso para editarla'; end if;

  delete from comp_tareas where comparativa_id = p_id
    and id not in (select (e->>'id')::uuid from jsonb_array_elements(p_tareas) e);
  insert into comp_tareas as t (id, comparativa_id, orden, nombre, nombre_original, unidad, cantidad, rubro, subobra,
    precios, origen_licen, tarea_id, material_id)
  select (e->>'id')::uuid, p_id, n, coalesce(trim(e->>'nombre'), ''), e->>'nombre_original', nullif(trim(e->>'unidad'), ''),
    (e->>'cantidad')::numeric, nullif(trim(e->>'rubro'), ''), nullif(trim(e->>'subobra'), ''),
    coalesce(e->'precios', '{}'::jsonb), e->>'origen_licen',
    -- Si en el medio se borró de la lista madre o del preciario, la tarea queda sin vínculo
    (select id from pres_tareas where id = (e->>'tarea_id')::uuid),
    (select id from pres_materiales where id = (e->>'material_id')::uuid)
  from jsonb_array_elements(p_tareas) with ordinality x(e, n)
  on conflict (id) do update set
    orden = excluded.orden, nombre = excluded.nombre, nombre_original = excluded.nombre_original, unidad = excluded.unidad,
    cantidad = excluded.cantidad, rubro = excluded.rubro, subobra = excluded.subobra, precios = excluded.precios,
    origen_licen = excluded.origen_licen, tarea_id = excluded.tarea_id, material_id = excluded.material_id,
    -- Si la reescribieron es otra tarea, y se vuelve a proponer; si solo se mejoró la redacción, sigue siendo la misma
    tarea_nueva_id = case when excluded.nombre = t.nombre or excluded.nombre_original is not null then t.tarea_nueva_id end
  where t.comparativa_id = p_id;
end;
$$;

-- ---------- Memoria de precios ----------
-- Precios de proveedores en todas las comparativas, también de obras que el usuario no tiene asignadas:
-- es lo que alimenta "Precios Licen". Solo para quienes arman comparativas.
create or replace function public.comp_memoria(p_excluir uuid)
returns table (id text, nombre text, unidad text, rubro text, precio numeric, proveedor text, ganador boolean, obra_id uuid, obra text, fecha date)
language sql stable security definer set search_path = public as $$
  select t.id::text || ':' || (p->>'id'), t.nombre, t.unidad, t.rubro, (t.precios->>(p->>'id'))::numeric, p->>'nombre',
    c.ganador_id is not distinct from p->>'id', c.obra_id, o.nombre, c.fecha
  from comp_comparativas c
  join comp_tareas t on t.comparativa_id = c.id
  cross join lateral jsonb_array_elements(c.proveedores) p
  left join obras o on o.id = c.obra_id
  where c.id <> p_excluir and t.nombre <> '' and mi_acceso('presupuestos') = 'edicion'
    and not coalesce((p->>'licen')::boolean, false)
    and coalesce((t.precios->>(p->>'id'))::numeric, 0) > 0;
$$;

revoke all on function public.comp_puede_ver(uuid), public.comp_puede_editar(uuid),
  public.comp_guardar(uuid, jsonb, jsonb), public.comp_memoria(uuid) from public, anon;
grant execute on function public.comp_puede_ver(uuid), public.comp_puede_editar(uuid),
  public.comp_guardar(uuid, jsonb, jsonb), public.comp_memoria(uuid) to authenticated;

commit;
