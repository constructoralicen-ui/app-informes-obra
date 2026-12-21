-- =============================================================
-- 011: Módulo de PRESUPUESTOS — presupuestos de los usuarios
-- Cada presupuesto guarda una copia de los precios del día en que se agregó cada tarea:
-- los ajustes posteriores de la planilla madre no lo modifican.
-- Ejecutar completo en Supabase > SQL Editor (después de 010).
-- =============================================================

create table if not exists public.pres_presupuestos (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null default auth.uid() references public.profiles(id) on delete set null,
  obra_id uuid references public.obras(id) on delete set null, -- obra existente de la app (opcional)
  obra_nombre text,                -- obra nueva que todavía no está en la app (opcional)
  titulo text,                     -- "Sin nombre" si está vacío
  iva numeric(6, 4) not null default 0.21,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pres_presupuestos_autor_idx on public.pres_presupuestos (autor_id, updated_at desc);
create index if not exists pres_presupuestos_obra_idx on public.pres_presupuestos (obra_id);

create table if not exists public.pres_items (
  id uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.pres_presupuestos(id) on delete cascade,
  tarea_id uuid references public.pres_tareas(id) on delete set null,
  tarea_nueva_id uuid references public.pres_tareas_nuevas(id) on delete set null,
  -- Copia de los datos de la madre al momento de agregarla
  rubro_id uuid references public.pres_rubros(id) on delete set null,
  rubro_codigo text,
  rubro_nombre text,
  rubro_orden int not null default 0,
  nombre text not null,
  unidad text not null,
  precio_material numeric(14, 2) not null default 0,
  precio_mano_obra numeric(14, 2) not null default 0,
  -- Lo que carga el usuario
  ubicacion text,
  cantidad numeric(14, 3),
  orden int not null default 0
);
create index if not exists pres_items_presupuesto_idx on public.pres_items (presupuesto_id, rubro_orden, orden);

-- ---------- Permisos ----------
-- Ve y edita un presupuesto: quien lo creó, el administrador y, si está asociado a una obra,
-- los miembros de esa obra (los lectores solo lo ven).
create or replace function public.pres_puede_ver(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or exists (
    select 1 from pres_presupuestos x
    where x.id = p and (x.autor_id = auth.uid() or (x.obra_id is not null and public.es_miembro(x.obra_id)))
  );
$$;
create or replace function public.pres_puede_editar(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or exists (
    select 1 from pres_presupuestos x
    where x.id = p and (x.autor_id = auth.uid() or (x.obra_id is not null and public.puede_editar(x.obra_id)))
  );
$$;

alter table public.pres_presupuestos enable row level security;
alter table public.pres_items enable row level security;

drop policy if exists "ver presupuestos" on public.pres_presupuestos;
create policy "ver presupuestos" on public.pres_presupuestos for select to authenticated
  using (public.pres_puede_ver(id));
drop policy if exists "crear presupuestos" on public.pres_presupuestos;
create policy "crear presupuestos" on public.pres_presupuestos for insert to authenticated
  with check (autor_id = auth.uid() and (obra_id is null or public.es_miembro(obra_id)));
drop policy if exists "editar presupuestos" on public.pres_presupuestos;
create policy "editar presupuestos" on public.pres_presupuestos for update to authenticated
  using (public.pres_puede_editar(id)) with check (obra_id is null or public.es_miembro(obra_id));
drop policy if exists "borrar presupuestos" on public.pres_presupuestos;
create policy "borrar presupuestos" on public.pres_presupuestos for delete to authenticated
  using (autor_id = auth.uid() or public.es_admin());

drop policy if exists "ver items" on public.pres_items;
create policy "ver items" on public.pres_items for select to authenticated
  using (public.pres_puede_ver(presupuesto_id));
drop policy if exists "editar items" on public.pres_items;
create policy "editar items" on public.pres_items for all to authenticated
  using (public.pres_puede_editar(presupuesto_id)) with check (public.pres_puede_editar(presupuesto_id));

grant select, insert, update, delete on public.pres_presupuestos to authenticated;
grant select, insert, update, delete on public.pres_items to authenticated;
revoke all on function public.pres_puede_ver(uuid) from public, anon;
revoke all on function public.pres_puede_editar(uuid) from public, anon;
grant execute on function public.pres_puede_ver(uuid) to authenticated;
grant execute on function public.pres_puede_editar(uuid) to authenticated;
