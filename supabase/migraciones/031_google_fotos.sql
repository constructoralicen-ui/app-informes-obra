-- =============================================================
-- 031: FOTOS Y AUDIOS EN GOOGLE — los originales pasan a Google Drive y Google Fotos
-- En Supabase queda una copia chica de cada foto. Solo guarda el registro: ejecutarla no mueve ni borra ningún archivo.
-- Como en la 030, nada de esto se puede leer ni escribir desde el navegador.
-- Ejecutar completo en Supabase > SQL Editor, después de la 030. Se puede correr más de una vez.
-- =============================================================
begin;

-- Permisos que aceptó la cuenta, y desde cuándo lo nuevo se muda solo (lo anterior se muda con el botón)
alter table public.drive_conexion add column if not exists permisos text;
alter table public.drive_conexion add column if not exists medios_desde timestamptz not null default now();
insert into public.drive_conexion (id) values (1) on conflict do nothing;

-- Álbum de Google Fotos de cada obra, creado por la app (Google no deja usar otros)
create table if not exists public.fotos_albumes (
  obra_id uuid primary key references public.obras(id) on delete cascade,
  album_id text not null,
  titulo text not null,
  enlace text,
  creado_at timestamptz not null default now()
);

-- Dónde quedó en Google el original de cada foto y audio
create table if not exists public.google_medios (
  archivo_id uuid primary key references public.archivos(id) on delete cascade,
  destino text not null check (destino in ('drive', 'fotos')),
  google_id text,
  enlace text,
  md5 text,                                     -- del original: si el archivo de Supabase ya no coincide, es la copia chica
  bytes bigint not null default 0,              -- peso del original
  subido_at timestamptz,
  liberado_at timestamptz,                      -- comprobado en Google y sacado de Supabase
  intentado_at timestamptz,
  error text
);

do $$
declare t text;
begin
  foreach t in array array['fotos_albumes', 'google_medios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Fotos y audios cuyo original sigue en Supabase, de informes y partes ya terminados
create or replace view public.google_medios_pendientes as
select a.id as archivo_id, a.informe_id, a.tipo, a.created_at, i.obra_id, i.tipo as informe_tipo,
       coalesce((o.metadata->>'size')::bigint, 0) as bytes, m.intentado_at, m.error
from public.archivos a
join public.informes i on i.id = a.informe_id
join storage.objects o on o.bucket_id = 'evidencias' and o.name = a.storage_path
left join public.google_medios m on m.archivo_id = a.id
where i.estado = 'listo' and m.liberado_at is null
  and (a.tipo = 'foto' or a.transcripcion is not null);
revoke all on public.google_medios_pendientes from public, anon, authenticated;
grant select on public.google_medios_pendientes to service_role;

commit;
