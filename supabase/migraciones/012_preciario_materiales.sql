-- =============================================================
-- 012: PRESUPUESTOS — preciario de materiales
-- Lista única de materiales (la misma que usan los consumos por tarea) con su precio.
-- Ejecutar completo en Supabase > SQL Editor (después de 011).
-- =============================================================
alter table public.pres_materiales add column if not exists codigo text;
alter table public.pres_materiales add column if not exists precio numeric(14, 2);
alter table public.pres_materiales add column if not exists proveedor text;
alter table public.pres_materiales add column if not exists observaciones text;
alter table public.pres_materiales add column if not exists activo boolean not null default true;
alter table public.pres_materiales add column if not exists updated_at timestamptz not null default now();
-- Los permisos ya están en 010: todos los usuarios ven los materiales y solo el administrador los edita.
