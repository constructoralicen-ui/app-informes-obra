-- =============================================================
-- 010: Módulo de PRESUPUESTOS — back de administración
-- Planilla madre (rubros y tareas con precios), materiales por tarea,
-- tareas nuevas propuestas por los usuarios, ajustes de precios e indicadores.
-- Todas las tablas llevan el prefijo pres_ para no mezclarse con las de informes.
-- Ejecutar completo en Supabase > SQL Editor.
-- =============================================================

-- ---------- Planilla madre ----------
create table if not exists public.pres_rubros (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,            -- "01", "02"… o "X"
  nombre text not null,
  orden int not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists pres_rubros_nombre_uq on public.pres_rubros (lower(nombre));

create table if not exists public.pres_tareas (
  id uuid primary key default gen_random_uuid(),
  rubro_id uuid not null references public.pres_rubros(id) on delete restrict,
  subtitulo text,                  -- agrupador dentro del rubro (ej. "PUERTAS Y VENTANAS")
  nombre text not null,
  unidad text not null,
  precio_material numeric(14, 2) not null default 0,
  precio_mano_obra numeric(14, 2) not null default 0,
  orden int not null default 0,
  activa boolean not null default true,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists pres_tareas_rubro_nombre_uq on public.pres_tareas (rubro_id, lower(nombre));
create index if not exists pres_tareas_rubro_idx on public.pres_tareas (rubro_id, orden);

-- ---------- Materiales y consumos por tarea ----------
create table if not exists public.pres_materiales (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  unidad text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists pres_materiales_uq on public.pres_materiales (lower(nombre), upper(unidad));

create table if not exists public.pres_consumos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.pres_tareas(id) on delete cascade,
  material_id uuid not null references public.pres_materiales(id) on delete restrict,
  consumo numeric(14, 4) not null,      -- por unidad de la tarea (m2, ml, u…)
  desperdicio numeric(6, 4) not null default 0, -- 0.05 = 5 %
  observaciones text,
  orden int not null default 0,
  unique (tarea_id, material_id)
);

-- ---------- Tareas nuevas propuestas por los usuarios ----------
create table if not exists public.pres_tareas_nuevas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  autor_id uuid references public.profiles(id) on delete set null,
  origen text,                     -- presupuesto u obra donde se creó
  rubro_id uuid references public.pres_rubros(id) on delete set null,
  nombre text not null,
  unidad text,
  ubicaciones text,
  precio_material numeric(14, 2),
  precio_mano_obra numeric(14, 2),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  observaciones text,              -- del coordinador
  tarea_id uuid references public.pres_tareas(id) on delete set null, -- la tarea creada en la madre al aprobar
  revisada_at timestamptz
);
create index if not exists pres_tareas_nuevas_estado_idx on public.pres_tareas_nuevas (estado, created_at);

-- ---------- Ajustes de precios ----------
create table if not exists public.pres_ajustes (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  autor_id uuid references public.profiles(id) on delete set null,
  pct_material numeric(8, 4) not null default 0,   -- 0.03 = 3 %
  pct_mano_obra numeric(8, 4) not null default 0,
  tareas_afectadas int not null default 0,
  estado text not null default 'aplicado' check (estado in ('aplicado', 'deshecho')),
  deshecho_at timestamptz,
  observaciones text,
  respaldo jsonb not null default '[]'::jsonb      -- precios anteriores, para deshacer
);

-- ---------- Indicadores de mercado (carga mensual) ----------
create table if not exists public.pres_indicadores (
  id uuid primary key default gen_random_uuid(),
  periodo date not null,           -- primer día del mes
  indicador text not null,         -- clave: uocra, cac_mat, cac_mo, icc_mat, icc_mo, ipc…
  valor numeric(16, 4),            -- valor del índice o valor hora (opcional)
  variacion numeric(8, 4),         -- variación mensual, 0.025 = 2,5 % (si se carga directa)
  fuente text,
  updated_at timestamptz not null default now(),
  unique (periodo, indicador)
);

-- ---------- Historial de importaciones del Excel madre ----------
create table if not exists public.pres_importaciones (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  autor_id uuid references public.profiles(id) on delete set null,
  archivo text,
  resumen jsonb
);

-- ---------- Permisos ----------
alter table public.pres_rubros enable row level security;
alter table public.pres_tareas enable row level security;
alter table public.pres_materiales enable row level security;
alter table public.pres_consumos enable row level security;
alter table public.pres_tareas_nuevas enable row level security;
alter table public.pres_ajustes enable row level security;
alter table public.pres_indicadores enable row level security;
alter table public.pres_importaciones enable row level security;

-- La planilla madre y los consumos los ven todos los usuarios (para armar presupuestos y consultar precios);
-- solo el administrador los modifica.
do $$
declare t text;
begin
  foreach t in array array['pres_rubros', 'pres_tareas', 'pres_materiales', 'pres_consumos'] loop
    execute format('drop policy if exists "ver %1$s" on public.%1$I', t);
    execute format('create policy "ver %1$s" on public.%1$I for select to authenticated using (true)', t);
    execute format('drop policy if exists "admin edita %1$s" on public.%1$I', t);
    execute format('create policy "admin edita %1$s" on public.%1$I for all to authenticated using (public.es_admin()) with check (public.es_admin())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  -- Solo administrador
  foreach t in array array['pres_ajustes', 'pres_indicadores', 'pres_importaciones'] loop
    execute format('drop policy if exists "admin %1$s" on public.%1$I', t);
    execute format('create policy "admin %1$s" on public.%1$I for all to authenticated using (public.es_admin()) with check (public.es_admin())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant usage, select on sequence public.pres_ajustes_id_seq to authenticated;
grant usage, select on sequence public.pres_importaciones_id_seq to authenticated;

-- Tareas nuevas: cualquier usuario propone; ve las suyas. El administrador ve y resuelve todas.
drop policy if exists "proponer tarea" on public.pres_tareas_nuevas;
create policy "proponer tarea" on public.pres_tareas_nuevas for insert to authenticated
  with check (autor_id = auth.uid() and estado = 'pendiente');
drop policy if exists "ver tareas nuevas" on public.pres_tareas_nuevas;
create policy "ver tareas nuevas" on public.pres_tareas_nuevas for select to authenticated
  using (autor_id = auth.uid() or public.es_admin());
drop policy if exists "admin resuelve tareas nuevas" on public.pres_tareas_nuevas;
create policy "admin resuelve tareas nuevas" on public.pres_tareas_nuevas for all to authenticated
  using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.pres_tareas_nuevas to authenticated;

-- ---------- Aplicar y deshacer ajustes (en una sola operación) ----------
create or replace function public.pres_aplicar_ajuste(p_material numeric, p_mano_obra numeric, p_obs text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  nuevo bigint;
  resp jsonb;
  n int;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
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
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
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

revoke all on function public.pres_aplicar_ajuste(numeric, numeric, text) from public, anon;
revoke all on function public.pres_deshacer_ajuste(bigint) from public, anon;
grant execute on function public.pres_aplicar_ajuste(numeric, numeric, text) to authenticated;
grant execute on function public.pres_deshacer_ajuste(bigint) to authenticated;
