-- =============================================================
-- 036: HONORARIOS (apartado de prueba, solo para administradores)
-- Ajuste mensual, novedades, planilla de prorrateo por obra, archivos exportados y análisis.
-- Todo lleva el prefijo hon_ y nada del resto de la app depende de estas tablas.
-- Ejecutar completo en Supabase > SQL Editor. Se puede correr más de una vez.
--
-- PARA SACAR EL APARTADO (borra sus datos): vaciar y borrar el bucket "honorarios" en Supabase > Storage y ejecutar
--   drop table if exists public.hon_ipc_estimado, public.hon_documentos, public.hon_actividad, public.hon_prorrateo, public.hon_novedades,
--     public.hon_honorarios, public.hon_meses, public.hon_asignaciones, public.hon_obras, public.hon_colaboradores, public.hon_config cascade;
--   drop function if exists public.hon_guardar_planilla(date, jsonb, jsonb);
--   drop policy if exists "admin honorarios" on storage.objects;
-- =============================================================
begin;

create table if not exists public.hon_config (
  id boolean primary key default true check (id),   -- una sola fila
  redondeo numeric not null default 5000,           -- los honorarios ajustados se redondean a este múltiplo
  valor_dia numeric not null default 0,             -- sábado, domingo o feriado trabajado
  iva numeric(6, 4) not null default 0.21,
  razones text[] not null default array['LICEN', 'BECON'],
  lista_clickup text,                               -- ID de la lista "Integrador de costos", donde están los pagos
  campo_pago text not null default 'Pago',          -- campos de esa lista: importe pagado, obra y empresa que pagó
  campo_obra text not null default 'Obra',
  campo_empresa text not null default 'Empresa'     -- solo cuentan los pagos de las razones sociales de arriba
);
insert into public.hon_config (id) values (true) on conflict do nothing;

create table if not exists public.hon_colaboradores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  puesto text,
  razon_social text not null default 'BECON',       -- a quién factura; cada mes se puede cambiar en la planilla
  iva boolean not null default false,               -- si factura con IVA
  ajusta boolean not null default true,             -- si le corresponde el ajuste mensual
  activo boolean not null default true,
  orden int not null default 0
);
create unique index if not exists hon_colaboradores_nombre_uq on public.hon_colaboradores (lower(nombre));

create table if not exists public.hon_obras (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  grupo text,
  clickup text,                                     -- cómo se llama en el campo Obra de ClickUp, si es distinto
  fija boolean not null default false,              -- aparece todos los meses aunque no tenga actividad (ej. oficina)
  activa boolean not null default true,
  orden int not null default 0
);
create unique index if not exists hon_obras_nombre_uq on public.hon_obras (lower(nombre));

create table if not exists public.hon_asignaciones (
  colaborador_id uuid not null references public.hon_colaboradores(id) on delete cascade,
  obra_id uuid not null references public.hon_obras(id) on delete cascade,
  primary key (colaborador_id, obra_id)
);

create table if not exists public.hon_meses (
  periodo date primary key check (extract(day from periodo) = 1),
  estado text not null default 'abierto' check (estado in ('abierto', 'confirmado')),
  pct numeric(8, 4),                                -- ajuste aplicado: 0.02 = 2 %; vacío en el primer mes
  ipc_real numeric(8, 4),                           -- solo si se carga a mano; si no, se usa el del INDEC
  nota text,
  confirmado_at timestamptz
);

-- Estimaciones del IPC de un mes que todavía no se publicó, una por referencia (REM, iProfesional, etc.)
create table if not exists public.hon_ipc_estimado (
  periodo date not null check (extract(day from periodo) = 1),
  fuente text not null,
  valor numeric(8, 4) not null,                     -- 0.018 = 1,8 %
  url text,
  detalle text,
  a_mano boolean not null default false,            -- la búsqueda automática no pisa lo que se escribió a mano
  actualizado_at timestamptz not null default now(),
  primary key (periodo, fuente)
);

create table if not exists public.hon_honorarios (
  periodo date not null references public.hon_meses(periodo) on delete cascade,
  colaborador_id uuid not null references public.hon_colaboradores(id) on delete restrict,
  base numeric(14, 2) not null default 0,
  razon_social text not null,
  iva boolean not null default false,
  primary key (periodo, colaborador_id)
);

create table if not exists public.hon_novedades (
  id uuid primary key default gen_random_uuid(),
  periodo date not null references public.hon_meses(periodo) on delete cascade,
  colaborador_id uuid not null references public.hon_colaboradores(id) on delete restrict,
  tipo text not null check (tipo in ('adelanto', 'viatico', 'dia', 'extra')),
  fecha date,
  cantidad numeric(10, 2) not null default 1,
  unitario numeric(14, 2) not null,
  importe numeric(14, 2) generated always as (round(cantidad * unitario, 2)) stored,
  detalle text,
  created_at timestamptz not null default now()
);
create index if not exists hon_novedades_periodo_idx on public.hon_novedades (periodo);

create table if not exists public.hon_prorrateo (
  periodo date not null references public.hon_meses(periodo) on delete cascade,
  colaborador_id uuid not null references public.hon_colaboradores(id) on delete restrict,
  obra_id uuid not null references public.hon_obras(id) on delete restrict,
  concepto text not null default 'honorario' check (concepto in ('honorario', 'iva')),
  importe numeric(14, 2) not null,
  primary key (periodo, colaborador_id, obra_id, concepto)
);

create table if not exists public.hon_actividad (
  periodo date not null references public.hon_meses(periodo) on delete cascade,
  obra_id uuid not null references public.hon_obras(id) on delete cascade,
  cantidad int not null default 0,                  -- pagos del mes en el Integrador de costos
  monto numeric(16, 2) not null default 0,          -- suma de los pagos
  detalle jsonb not null default '{}'::jsonb,       -- {empresa: importe}
  actualizado_at timestamptz not null default now(),
  primary key (periodo, obra_id)
);

create table if not exists public.hon_documentos (
  id uuid primary key default gen_random_uuid(),
  periodo date not null,
  nombre text not null,
  formato text not null check (formato in ('pdf', 'xlsx')),
  colaborador_id uuid references public.hon_colaboradores(id) on delete set null, -- null: la planilla entera
  ruta text not null,
  created_at timestamptz not null default now()
);
create index if not exists hon_documentos_periodo_idx on public.hon_documentos (periodo desc, created_at desc);

-- ---------- Permisos: solo administradores ----------
do $$
declare t text;
begin
  foreach t in array array['hon_config', 'hon_colaboradores', 'hon_obras', 'hon_asignaciones', 'hon_meses', 'hon_honorarios',
    'hon_ipc_estimado', 'hon_novedades', 'hon_prorrateo', 'hon_actividad', 'hon_documentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "admin %1$s" on public.%1$I', t);
    execute format('create policy "admin %1$s" on public.%1$I for all to authenticated using ((select public.es_admin())) with check ((select public.es_admin()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- Guardar la planilla (todo junto o nada) ----------
create or replace function public.hon_guardar_planilla(p_periodo date, p_filas jsonb, p_razones jsonb) returns void
language plpgsql set search_path = public as $$
begin
  perform 1 from hon_meses where periodo = p_periodo and estado = 'abierto' for update;
  if not found then raise exception 'El mes está confirmado: reabrilo para modificarlo'; end if;
  update hon_honorarios h set razon_social = p_razones->>(h.colaborador_id::text)
    where h.periodo = p_periodo and p_razones ? (h.colaborador_id::text);
  delete from hon_prorrateo where periodo = p_periodo;
  insert into hon_prorrateo (periodo, colaborador_id, obra_id, concepto, importe)
    select p_periodo, (e->>'colaborador_id')::uuid, (e->>'obra_id')::uuid, e->>'concepto', (e->>'importe')::numeric
    from jsonb_array_elements(p_filas) e where (e->>'importe')::numeric <> 0;
end;
$$;
revoke all on function public.hon_guardar_planilla(date, jsonb, jsonb) from public, anon;
grant execute on function public.hon_guardar_planilla(date, jsonb, jsonb) to authenticated;

-- ---------- Archivos exportados ----------
insert into storage.buckets (id, name, public) values ('honorarios', 'honorarios', false) on conflict (id) do nothing;
drop policy if exists "admin honorarios" on storage.objects;
create policy "admin honorarios" on storage.objects for all to authenticated
  using (bucket_id = 'honorarios' and (select public.es_admin()))
  with check (bucket_id = 'honorarios' and (select public.es_admin()));

commit;
