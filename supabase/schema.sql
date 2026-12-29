-- =============================================================
-- App de informes de obra: esquema de base de datos (Supabase)
-- Ejecutar completo en Supabase > SQL Editor.
-- =============================================================

-- Perfiles de usuario (uno por cada usuario de Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nombre text,
  rol text not null default 'usuario' check (rol in ('admin', 'usuario')),
  clickup_user_id text, -- id de ClickUp para asignar tareas como "encargado"
  created_at timestamptz not null default now()
);

-- Obras
create table if not exists public.obras (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  direccion text,
  clickup_list_id text, -- cada obra tiene su propia lista en ClickUp
  activa boolean not null default true,
  created_at timestamptz not null default now()
);

-- Qué usuarios trabajan en qué obra y con qué permiso
create table if not exists public.obra_miembros (
  obra_id uuid not null references public.obras(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  permiso text not null default 'editor' check (permiso in ('editor', 'lector')),
  primary key (obra_id, user_id)
);

-- Informes
create table if not exists public.informes (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras(id) on delete cascade,
  autor_id uuid not null references public.profiles(id),
  titulo text,
  notas text,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'procesando', 'listo', 'error')),
  error text,
  transcripcion text,
  contenido jsonb, -- informe generado por la IA
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Audios y fotos de cada informe (los archivos viven en Storage)
create table if not exists public.archivos (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes(id) on delete cascade,
  tipo text not null check (tipo in ('audio', 'foto')),
  storage_path text not null,
  mime text,
  transcripcion text,
  created_at timestamptz not null default now()
);

-- Tareas generadas
create table if not exists public.tareas (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes(id) on delete cascade,
  obra_id uuid not null references public.obras(id) on delete cascade,
  titulo text not null,
  descripcion text,
  rubro text,
  proveedor text,
  encargado text,
  encargado_id uuid references public.profiles(id),
  prioridad text not null default 'normal'
    check (prioridad in ('urgente', 'alta', 'normal', 'baja')),
  fecha_creacion date not null default current_date,
  fecha_limite date,
  incluir boolean not null default true,
  clickup_task_id text,
  clickup_url text,
  created_at timestamptz not null default now()
);

create index if not exists informes_obra_idx on public.informes(obra_id);
create index if not exists tareas_informe_idx on public.tareas(informe_id);
create index if not exists archivos_informe_idx on public.archivos(informe_id);

-- ---------- Funciones de permisos ----------
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and rol = 'admin');
$$;

create or replace function public.es_miembro(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or exists (
    select 1 from obra_miembros where obra_id = o and user_id = auth.uid()
  );
$$;

create or replace function public.puede_editar(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or exists (
    select 1 from obra_miembros
    where obra_id = o and user_id = auth.uid() and permiso = 'editor'
  );
$$;

-- Crear perfil automáticamente al registrar un usuario.
-- El primer usuario que se registra queda como admin.
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, nombre, rol)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    case when (select count(*) from profiles) = 0 then 'admin' else 'usuario' end
  );
  return new;
end;
$$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- ---------- Seguridad por filas (RLS) ----------
alter table public.profiles enable row level security;
alter table public.obras enable row level security;
alter table public.obra_miembros enable row level security;
alter table public.informes enable row level security;
alter table public.archivos enable row level security;
alter table public.tareas enable row level security;

-- profiles
drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated using (true);
drop policy if exists "admin edita perfiles" on public.profiles;
create policy "admin edita perfiles" on public.profiles for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

-- obras
drop policy if exists "ver obras" on public.obras;
create policy "ver obras" on public.obras for select to authenticated using (public.es_miembro(id));
drop policy if exists "admin gestiona obras" on public.obras;
create policy "admin gestiona obras" on public.obras for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

-- obra_miembros
drop policy if exists "ver miembros" on public.obra_miembros;
create policy "ver miembros" on public.obra_miembros for select to authenticated
  using (public.es_miembro(obra_id));
drop policy if exists "admin gestiona miembros" on public.obra_miembros;
create policy "admin gestiona miembros" on public.obra_miembros for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

-- informes
drop policy if exists "ver informes" on public.informes;
create policy "ver informes" on public.informes for select to authenticated
  using (public.es_miembro(obra_id));
drop policy if exists "crear informes" on public.informes;
create policy "crear informes" on public.informes for insert to authenticated
  with check (public.puede_editar(obra_id) and autor_id = auth.uid());
drop policy if exists "editar informes" on public.informes;
create policy "editar informes" on public.informes for update to authenticated
  using (public.puede_editar(obra_id));
drop policy if exists "borrar informes" on public.informes;
create policy "borrar informes" on public.informes for delete to authenticated
  using (public.es_admin() or autor_id = auth.uid());

-- archivos
drop policy if exists "ver archivos" on public.archivos;
create policy "ver archivos" on public.archivos for select to authenticated
  using (exists (select 1 from informes i where i.id = informe_id and public.es_miembro(i.obra_id)));
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using (exists (select 1 from informes i where i.id = informe_id and public.puede_editar(i.obra_id)))
  with check (exists (select 1 from informes i where i.id = informe_id and public.puede_editar(i.obra_id)));

-- tareas
drop policy if exists "ver tareas" on public.tareas;
create policy "ver tareas" on public.tareas for select to authenticated
  using (public.es_miembro(obra_id));
drop policy if exists "gestionar tareas" on public.tareas;
create policy "gestionar tareas" on public.tareas for all to authenticated
  using (public.puede_editar(obra_id)) with check (public.puede_editar(obra_id));

-- ---------- Storage: bucket privado para audios y fotos ----------
-- Ruta de cada archivo: <obra_id>/<informe_id>/<nombre>
insert into storage.buckets (id, name, public)
values ('evidencias', 'evidencias', false)
on conflict (id) do nothing;

drop policy if exists "leer evidencias" on storage.objects;
create policy "leer evidencias" on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and public.es_miembro(((storage.foldername(name))[1])::uuid));
drop policy if exists "subir evidencias" on storage.objects;
create policy "subir evidencias" on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and public.puede_editar(((storage.foldername(name))[1])::uuid));
drop policy if exists "borrar evidencias" on storage.objects;
create policy "borrar evidencias" on storage.objects for delete to authenticated
  using (bucket_id = 'evidencias' and public.puede_editar(((storage.foldername(name))[1])::uuid));

-- ---------- Permisos de acceso a las tablas ----------
-- En proyectos nuevos de Supabase hacen falta para que la app pueda leer y escribir.
-- La seguridad real la siguen dando las políticas RLS de arriba.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- ---------- v2: campos extra de las tareas (ClickUp) ----------
alter table public.tareas add column if not exists ubicacion text;
alter table public.tareas add column if not exists unidad text;
alter table public.tareas add column if not exists cantidad numeric;
alter table public.tareas add column if not exists subobra text;
alter table public.tareas add column if not exists fotos int[] not null default '{}';

-- ---------- v3: indicaciones para la IA ----------
create table if not exists public.ajustes (
  clave text primary key,
  valor text
);
alter table public.ajustes enable row level security;
drop policy if exists "ver ajustes" on public.ajustes;
create policy "ver ajustes" on public.ajustes for select to authenticated using (true);
drop policy if exists "admin edita ajustes" on public.ajustes;
create policy "admin edita ajustes" on public.ajustes for all to authenticated
  using (public.es_admin()) with check (public.es_admin());
grant all on public.ajustes to anon, authenticated, service_role;

alter table public.obras add column if not exists indicaciones_ia text;

-- ---------- v4: tarea del informe en ClickUp ----------
alter table public.informes add column if not exists clickup_task_id text;
alter table public.informes add column if not exists clickup_url text;

-- ---------- v6: ajustes de seguridad (ver migraciones/006_seguridad.sql) ----------
-- 1) Visitantes sin iniciar sesión (rol "anon"): no necesitan tocar ninguna tabla.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 2) Perfiles: cada usuario ve el suyo, los de quienes comparten alguna obra con él
--    y los administradores. El admin ve todos.
create or replace function public.comparte_obra(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from obra_miembros a
    join obra_miembros b on b.obra_id = a.obra_id
    where a.user_id = auth.uid() and b.user_id = u
  );
$$;
revoke execute on function public.comparte_obra(uuid) from anon;

drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated
  using (id = auth.uid() or rol = 'admin' or public.es_admin() or public.comparte_obra(id));

-- 3) Ajustes: la clave secreta de la sincronización con ClickUp solo la ve el admin.
drop policy if exists "ver ajustes" on public.ajustes;
create policy "ver ajustes" on public.ajustes for select to authenticated
  using (public.es_admin() or clave not in ('clickup_webhooks'));

-- 4) Archivos: la ruta del archivo tiene que ser de la misma obra y del mismo informe.
drop policy if exists "gestionar archivos" on public.archivos;
create policy "gestionar archivos" on public.archivos for all to authenticated
  using (exists (select 1 from informes i where i.id = informe_id and public.puede_editar(i.obra_id)))
  with check (exists (
    select 1 from informes i
    where i.id = informe_id
      and public.puede_editar(i.obra_id)
      and storage_path like i.obra_id::text || '/' || i.id::text || '/%'
  ));

-- 5) Informes: al editar no se puede cambiar el autor ni pasar el informe a una obra ajena.
drop policy if exists "editar informes" on public.informes;
create policy "editar informes" on public.informes for update to authenticated
  using (public.puede_editar(obra_id))
  with check (public.puede_editar(obra_id));


-- 007: tipo de informe (Informe de visita / Parte semanal)
alter table public.informes add column if not exists tipo text not null default 'visita';
alter table public.informes drop constraint if exists informes_tipo_check;
alter table public.informes add constraint informes_tipo_check check (tipo in ('visita', 'semanal'));
create index if not exists informes_obra_tipo_idx on public.informes(obra_id, tipo, created_at desc);

-- 008: tandas de la carga rápida (varias fotos con sus audios que se mandan juntas)
-- En ClickUp: "Informe de visita (Encargado) - fecha" > "Foto N (Encargado) - Prioridad" > tareas
create table if not exists public.tandas (
  id uuid primary key,
  obra_id uuid not null references public.obras(id) on delete cascade,
  titulo text,
  clickup_task_id text,
  clickup_url text,
  created_at timestamptz not null default now()
);
alter table public.tandas enable row level security;
drop policy if exists "ver tandas" on public.tandas;
create policy "ver tandas" on public.tandas for select to authenticated
  using (public.es_miembro(obra_id));
drop policy if exists "crear tandas" on public.tandas;
create policy "crear tandas" on public.tandas for insert to authenticated
  with check (public.puede_editar(obra_id));
grant select, insert on public.tandas to authenticated;
grant all on public.tandas to service_role;

alter table public.informes add column if not exists tanda_id uuid references public.tandas(id) on delete set null;
alter table public.informes add column if not exists tanda_orden int;
create index if not exists informes_tanda_idx on public.informes(tanda_id);

-- ---------- v9: consumo de IA y espacio usado (ver migraciones/009_consumo.sql) ----------
create table if not exists public.consumo_ia (
  id bigserial primary key,
  proveedor text not null check (proveedor in ('claude', 'openai')),
  modelo text,
  informe_id uuid references public.informes(id) on delete set null,
  tokens_entrada int not null default 0,
  tokens_salida int not null default 0,
  costo_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists consumo_ia_fecha_idx on public.consumo_ia(proveedor, created_at);
alter table public.consumo_ia enable row level security;
drop policy if exists "admin ve consumo" on public.consumo_ia;
create policy "admin ve consumo" on public.consumo_ia for select to authenticated
  using (public.es_admin());
grant select on public.consumo_ia to authenticated;
grant all on public.consumo_ia to service_role;
grant usage, select on sequence public.consumo_ia_id_seq to service_role;

-- Espacio usado: archivos (fotos y audios) y base de datos, en bytes. Solo para administradores.
create or replace function public.uso_supabase() returns json
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not public.es_admin() then
    raise exception 'Solo administradores';
  end if;
  return json_build_object(
    'archivos', coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0),
    'base', pg_database_size(current_database())
  );
end;
$$;
revoke all on function public.uso_supabase() from public, anon;
grant execute on function public.uso_supabase() to authenticated;

-- ---------- SubObra de cada nota (035) ----------
alter table public.informes add column if not exists subobras jsonb;
