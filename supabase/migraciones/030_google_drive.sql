-- =============================================================
-- 030: GOOGLE DRIVE — guardar presupuestos, comparativas y partes en carpetas de Drive
-- Ninguna de estas tablas se puede leer ni escribir desde el navegador: tienen RLS sin políticas y solo las
-- usa el servidor de la app (ahí están las claves de Google).
-- Ejecutar completo en Supabase > SQL Editor. No depende de las 024 a 026. Se puede correr más de una vez.
-- =============================================================
begin;

-- Una sola cuenta de Google para toda la app
create table if not exists public.drive_conexion (
  id int primary key default 1 check (id = 1),
  client_id text,
  client_secret text,
  refresh_token text,
  cuenta text,                                  -- mail de la cuenta conectada
  usuario_id uuid references public.profiles(id) on delete set null, -- administrador que la conectó
  conectado_at timestamptz,
  carpetas jsonb not null default '{}'::jsonb,  -- { "presupuesto": { "id": "...", "nombre": "..." }, ... }
  error text                                    -- por qué dejó de andar la conexión
);

-- Subcarpeta de cada obra dentro de la carpeta elegida para cada tipo de documento
create table if not exists public.drive_carpetas (
  tipo text not null,
  raiz_id text not null,
  obra text not null,                           -- id de la obra, o su nombre si no está en la app
  carpeta_id text not null,
  primary key (tipo, raiz_id, obra)
);

-- Estado de cada documento: cuándo cambió y cuándo se guardó por última vez en Drive
create table if not exists public.drive_documentos (
  tipo text not null,
  documento_id uuid not null,
  pedido_at timestamptz,
  intentado_at timestamptz,
  guardado_at timestamptz,
  ocupado_hasta timestamptz,                    -- alguien lo está subiendo
  error text,
  primary key (tipo, documento_id)
);

-- Archivos de cada documento en Drive (uno por formato)
create table if not exists public.drive_archivos (
  tipo text not null,
  documento_id uuid not null,
  formato text not null check (formato in ('pdf', 'xlsx')),
  archivo_id text not null,
  nombre text not null,
  carpeta_id text not null,
  enlace text,
  md5 text,                                     -- lo último que subió la app: si en Drive hay otra cosa, lo editaron allá
  subido_at timestamptz,
  primary key (tipo, documento_id, formato)
);

do $$
declare t text;
begin
  foreach t in array array['drive_conexion', 'drive_carpetas', 'drive_documentos', 'drive_archivos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

commit;
