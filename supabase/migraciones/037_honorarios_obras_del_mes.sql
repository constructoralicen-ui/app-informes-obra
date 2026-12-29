-- =============================================================
-- 037: HONORARIOS, obras que se agregan o se quitan a mano en la planilla de cada mes
-- Requiere la 036. Se puede correr más de una vez.
-- =============================================================
alter table public.hon_meses
  add column if not exists obras_agregadas uuid[] not null default '{}',  -- se muestran aunque no tengan pagos
  add column if not exists obras_quitadas uuid[] not null default '{}';   -- no se muestran ni se les reparte, aunque tengan pagos
notify pgrst, 'reload schema';
