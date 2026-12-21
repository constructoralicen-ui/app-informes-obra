-- =============================================================
-- 016: PRESUPUESTOS generados desde un informe de visita
-- informe_id: de qué informe salió (para verlo también dentro del informe).
-- tipo: 'presupuesto' (con su listado de materiales) o 'materiales' (solo el listado).
-- Ejecutar completo en Supabase > SQL Editor (después de 012).
-- =============================================================
alter table public.pres_presupuestos add column if not exists informe_id uuid references public.informes(id) on delete set null;
alter table public.pres_presupuestos add column if not exists tipo text not null default 'presupuesto';
alter table public.pres_presupuestos drop constraint if exists pres_presupuestos_tipo_check;
alter table public.pres_presupuestos add constraint pres_presupuestos_tipo_check check (tipo in ('presupuesto', 'materiales'));
create index if not exists pres_presupuestos_informe_idx on public.pres_presupuestos (informe_id);
-- Los permisos ya están en 011: lo ven y editan quien lo creó, el administrador y los miembros de la obra.
