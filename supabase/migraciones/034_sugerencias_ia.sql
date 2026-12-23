-- =============================================================
-- 034: SUGERENCIAS DE LA IA
-- Palabras, marcas, materiales, tareas o situaciones de los informes y partes que la IA no supo resolver o que
-- no están en la planilla madre. El administrador las revisa en Configuración > Indicaciones para la IA.
-- Ejecutar completo en Supabase > SQL Editor. Se puede correr más de una vez.
-- =============================================================
begin;

create table if not exists public.ia_sugerencias (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clave text not null unique,      -- la expresión sin tildes ni mayúsculas: lo mismo no se sugiere dos veces
  tipo text not null check (tipo in ('marca', 'palabra', 'material', 'tarea', 'situacion')),
  expresion text not null,         -- tal como se dijo
  motivo text,                     -- qué no se pudo resolver
  propuesta text,                  -- qué cree la IA que es
  rubro text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'incorporada', 'descartada')),
  respuesta text,                  -- qué se hizo con ella
  resuelta_at timestamptz
);
create index if not exists ia_sugerencias_estado_idx on public.ia_sugerencias (estado, created_at);

-- En qué informes o partes apareció
create table if not exists public.ia_sugerencias_usos (
  sugerencia_id uuid not null references public.ia_sugerencias(id) on delete cascade,
  informe_id uuid not null references public.informes(id) on delete cascade,
  frase text,
  created_at timestamptz not null default now(),
  primary key (sugerencia_id, informe_id)
);
create index if not exists ia_sugerencias_usos_informe_idx on public.ia_sugerencias_usos (informe_id);

-- Las carga el servidor al armar cada informe; las ve y resuelve solo el administrador
alter table public.ia_sugerencias enable row level security;
alter table public.ia_sugerencias_usos enable row level security;
drop policy if exists "admin ve sugerencias de la IA" on public.ia_sugerencias;
create policy "admin ve sugerencias de la IA" on public.ia_sugerencias for select to authenticated
  using ((select public.es_admin()));
drop policy if exists "admin resuelve sugerencias de la IA" on public.ia_sugerencias;
create policy "admin resuelve sugerencias de la IA" on public.ia_sugerencias for update to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));
drop policy if exists "admin ve usos de sugerencias" on public.ia_sugerencias_usos;
create policy "admin ve usos de sugerencias" on public.ia_sugerencias_usos for select to authenticated
  using ((select public.es_admin()));
revoke all on public.ia_sugerencias, public.ia_sugerencias_usos from anon, authenticated;
grant select, update on public.ia_sugerencias to authenticated;
grant select on public.ia_sugerencias_usos to authenticated;
grant all on public.ia_sugerencias, public.ia_sugerencias_usos to service_role;

commit;
