-- =============================================================
-- 024: PRESUPUESTOS — sugerencias de precio de los usuarios y mejoras de Tareas nuevas
-- 1) Cualquier usuario puede sugerir otro precio para una tarea de la planilla madre o un material del preciario,
--    desde los sectores que usa (presupuestos, informes, comparativas). No cambia nada hasta que se aprueba en el back.
-- 2) Tareas nuevas: guarda el texto tal como se escribió o se dijo en el audio, la redacción sugerida y quién la cargó,
--    y permite incorporarla al preciario de materiales además de a la planilla madre.
-- Ejecutar completo en Supabase > SQL Editor (después de 023). Se puede correr más de una vez.
-- =============================================================
begin;

-- ---------- Sugerencias de precio ----------
create table if not exists public.pres_sugerencias_precio (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  autor_id uuid references public.profiles(id) on delete set null,
  autor_nombre text,               -- copia: se sigue viendo aunque se borre el usuario
  sector text not null check (sector in ('presupuesto', 'informe', 'parte', 'comparativa')),
  origen text,                     -- desde qué presupuesto, informe o comparativa se sugirió
  tarea_id uuid references public.pres_tareas(id) on delete set null,
  material_id uuid references public.pres_materiales(id) on delete set null,
  -- Copia de lo que había al sugerir
  nombre text not null,
  unidad text not null,
  actual_material numeric(14, 2),  -- en un material del preciario, su precio
  actual_mano_obra numeric(14, 2),
  -- Lo sugerido, sin IVA. Vacío: ese precio no se toca
  precio_material numeric(14, 2) check (precio_material >= 0),
  precio_mano_obra numeric(14, 2) check (precio_mano_obra >= 0),
  motivo text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  observaciones text,              -- de quien la revisa
  revisada_at timestamptz,
  check (num_nonnulls(tarea_id, material_id) <= 1)
);
create index if not exists pres_sugerencias_precio_estado_idx on public.pres_sugerencias_precio (estado, created_at);

alter table public.pres_sugerencias_precio enable row level security;
drop policy if exists "ver sugerencias de precio" on public.pres_sugerencias_precio;
create policy "ver sugerencias de precio" on public.pres_sugerencias_precio for select to authenticated
  using (autor_id = (select auth.uid()) or (select public.pres_es_admin()));
drop policy if exists "back resuelve sugerencias de precio" on public.pres_sugerencias_precio;
create policy "back resuelve sugerencias de precio" on public.pres_sugerencias_precio for update to authenticated
  using ((select public.pres_es_admin())) with check ((select public.pres_es_admin()));
-- Se crean solo con pres_sugerir_precio, que copia los precios vigentes
revoke all on public.pres_sugerencias_precio from anon, authenticated;
grant select, update on public.pres_sugerencias_precio to authenticated;
grant all on public.pres_sugerencias_precio to service_role;

-- Tareas y materiales para elegir al sugerir. Los ve todo usuario con algún sector; los precios, solo quien ya
-- los puede consultar (sectores precios o presupuestos). Devuelve un solo valor para no toparse con el límite de filas.
create or replace function public.pres_catalogo_sugerir(p_tipo text default null, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  con_precio boolean := mi_acceso('precios') <> 'ninguno' or mi_acceso('presupuestos') <> 'ninguno';
begin
  if not con_precio and mi_acceso('informes') = 'ninguno' and mi_acceso('partes') = 'ninguno' then
    raise exception 'No tenés acceso a ningún sector';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x)) from (
      select 'tarea' as tipo, t.id, t.nombre, t.unidad, r.nombre as rubro, con_precio as ve_precio,
        case when con_precio then t.precio_material end as material,
        case when con_precio then t.precio_mano_obra end as mano_obra
      from pres_tareas t join pres_rubros r on r.id = t.rubro_id
      where coalesce(p_tipo, 'tarea') = 'tarea' and (p_id is null or t.id = p_id) and (p_id is not null or (t.activa and r.activo))
      union all
      select 'material', m.id, m.nombre, m.unidad, coalesce(r.nombre, 'Sin rubro'), con_precio,
        case when con_precio then m.precio end, null
      from pres_materiales m left join pres_rubros_materiales r on r.id = m.rubro_id
      where coalesce(p_tipo, 'material') = 'material' and (p_id is null or m.id = p_id) and (p_id is not null or m.activo)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Guarda la sugerencia. Si el usuario ya tenía una pendiente para lo mismo, la reemplaza.
create or replace function public.pres_sugerir_precio(
  p_tipo text, p_id uuid, p_material numeric, p_mano_obra numeric, p_motivo text, p_sector text, p_origen text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  n text; u text; am numeric; ao numeric;
  sm numeric := round(p_material, 2);
  so numeric := round(p_mano_obra, 2);
  nueva uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from unnest(array['informes', 'partes', 'presupuestos', 'precios']) s where mi_acceso(s) <> 'ninguno'
  ) then raise exception 'No tenés acceso a ningún sector'; end if;
  if p_tipo = 'tarea' then
    select nombre, unidad, precio_material, precio_mano_obra into n, u, am, ao from pres_tareas where id = p_id;
  elsif p_tipo = 'material' then
    select nombre, unidad, precio into n, u, am from pres_materiales where id = p_id;
    so := null;
  end if;
  if n is null then raise exception 'No encontré esa tarea o material'; end if;
  if sm < 0 or so < 0 then raise exception 'El precio no puede ser negativo'; end if;
  if sm = am then sm := null; end if;
  if so = ao then so := null; end if;
  if sm is null and so is null then raise exception 'Cargá un precio distinto del actual'; end if;

  delete from pres_sugerencias_precio
    where autor_id = auth.uid() and estado = 'pendiente' and coalesce(tarea_id, material_id) = p_id;
  insert into pres_sugerencias_precio
    (autor_id, autor_nombre, sector, origen, tarea_id, material_id, nombre, unidad, actual_material, actual_mano_obra, precio_material, precio_mano_obra, motivo)
  select auth.uid(), coalesce(nombre, email), p_sector, nullif(trim(p_origen), ''),
    case when p_tipo = 'tarea' then p_id end, case when p_tipo = 'material' then p_id end,
    n, u, am, ao, sm, so, nullif(trim(p_motivo), '')
  from profiles where id = auth.uid()
  returning id into nueva;
  return nueva;
end;
$$;

-- Aprueba (con los precios que haya dejado quien revisa), rechaza o reabre, en una sola operación.
create or replace function public.pres_resolver_sugerencia(
  p_id uuid, p_accion text, p_material numeric default null, p_mano_obra numeric default null, p_obs text default null
) returns void
language plpgsql set search_path = public as $$
declare
  s pres_sugerencias_precio;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para editar los precios'; end if;
  select * into s from pres_sugerencias_precio where id = p_id for update;
  if s.id is null then raise exception 'No encontré la sugerencia'; end if;

  if p_accion = 'reabrir' then
    if s.estado <> 'rechazada' then raise exception 'Solo se puede reabrir una sugerencia rechazada'; end if;
    update pres_sugerencias_precio set estado = 'pendiente', revisada_at = null where id = p_id;
    return;
  end if;
  if s.estado <> 'pendiente' then raise exception 'Esta sugerencia ya fue resuelta'; end if;

  if p_accion = 'rechazar' then
    update pres_sugerencias_precio
      set estado = 'rechazada', observaciones = nullif(trim(p_obs), ''), revisada_at = now() where id = p_id;
  elsif p_accion = 'aprobar' then
    if p_material is null and p_mano_obra is null then raise exception 'Cargá el precio'; end if;
    if p_material < 0 or p_mano_obra < 0 then raise exception 'El precio no puede ser negativo'; end if;
    if s.tarea_id is not null then
      update pres_tareas set
        precio_material = coalesce(round(p_material, 2), precio_material),
        precio_mano_obra = coalesce(round(p_mano_obra, 2), precio_mano_obra),
        updated_at = now()
      where id = s.tarea_id;
    elsif s.material_id is not null then
      if p_material is null then raise exception 'Cargá el precio'; end if;
      -- Un precio cambiado a mano deja de tener la fecha que traía del Excel
      update pres_materiales set precio = round(p_material, 2), fecha_precio = null, updated_at = now() where id = s.material_id;
    else
      raise exception 'Esa tarea o material ya no existe: solo se puede rechazar';
    end if;
    update pres_sugerencias_precio set
      estado = 'aprobada', observaciones = nullif(trim(p_obs), ''), revisada_at = now(),
      precio_material = round(p_material, 2),
      precio_mano_obra = case when s.tarea_id is not null then round(p_mano_obra, 2) end
    where id = p_id;
  else
    raise exception 'Acción desconocida';
  end if;
end;
$$;

revoke all on function public.pres_catalogo_sugerir(text, uuid) from public, anon;
revoke all on function public.pres_sugerir_precio(text, uuid, numeric, numeric, text, text, text) from public, anon;
revoke all on function public.pres_resolver_sugerencia(uuid, text, numeric, numeric, text) from public, anon;
grant execute on function public.pres_catalogo_sugerir(text, uuid) to authenticated;
grant execute on function public.pres_sugerir_precio(text, uuid, numeric, numeric, text, text, text) to authenticated;
grant execute on function public.pres_resolver_sugerencia(uuid, text, numeric, numeric, text) to authenticated;

-- ---------- Tareas nuevas ----------
-- Frase del audio o la nota de la que salió cada tarea del informe
alter table public.tareas add column if not exists texto_original text;

alter table public.pres_tareas_nuevas add column if not exists texto_original text;   -- como se escribió o se dijo
alter table public.pres_tareas_nuevas add column if not exists nombre_sugerido text;  -- redacción propuesta por la IA
alter table public.pres_tareas_nuevas add column if not exists sugerido_para text;    -- el texto para el que se pidió
alter table public.pres_tareas_nuevas add column if not exists cargada_por text;      -- encargado que la cargó
alter table public.pres_tareas_nuevas add column if not exists autor_nombre text;     -- quien la mandó a aprobar
alter table public.pres_tareas_nuevas add column if not exists informe_id uuid references public.informes(id) on delete set null;
-- Si se incorporó al preciario en lugar de a la planilla madre
alter table public.pres_tareas_nuevas add column if not exists material_id uuid references public.pres_materiales(id) on delete set null;

-- El texto original y los nombres se completan solos, venga la tarea de donde venga
create or replace function public.pres_tarea_nueva_origen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.texto_original := coalesce(nullif(trim(new.texto_original), ''), new.nombre);
    new.autor_nombre := (select coalesce(nombre, email) from profiles where id = new.autor_id);
    new.cargada_por := coalesce(nullif(trim(new.cargada_por), ''), new.autor_nombre);
  elsif new.estado = 'pendiente' and old.estado = 'pendiente' and new.nombre <> old.nombre and new.texto_original = old.nombre then
    -- El propio autor corrigió su propuesta antes de que se revise
    new.texto_original := new.nombre;
  end if;
  return new;
end;
$$;
revoke all on function public.pres_tarea_nueva_origen() from public, anon, authenticated;
drop trigger if exists pres_tareas_nuevas_origen on public.pres_tareas_nuevas;
create trigger pres_tareas_nuevas_origen before insert or update of nombre on public.pres_tareas_nuevas
  for each row execute function public.pres_tarea_nueva_origen();

-- Las que ya estaban: en las aprobadas el nombre pudo cambiar al aprobar, así que su original no se conoce
update public.pres_tareas_nuevas set texto_original = nombre where texto_original is null and estado <> 'aprobada';
update public.pres_tareas_nuevas t set autor_nombre = coalesce(p.nombre, p.email), cargada_por = coalesce(t.cargada_por, p.nombre, p.email)
  from public.profiles p where p.id = t.autor_id and t.autor_nombre is null;

commit;
