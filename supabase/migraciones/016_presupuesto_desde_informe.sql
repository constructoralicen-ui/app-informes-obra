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

-- Corrige 011: al crear un presupuesto, un usuario que no es administrador recibía "new row violates
-- row-level security policy", porque la función pres_puede_ver busca la fila en la tabla y todavía no está.
-- Son los mismos permisos (autor, administrador y miembros de la obra), leídos de la propia fila.
drop policy if exists "ver presupuestos" on public.pres_presupuestos;
create policy "ver presupuestos" on public.pres_presupuestos for select to authenticated
  using (autor_id = auth.uid() or public.es_admin() or (obra_id is not null and public.es_miembro(obra_id)));
