-- =============================================================
-- 035: SUBOBRA DE CADA NOTA
-- Guarda la SubObra que se elige al cargar un informe de visita o un parte semanal.
-- Ejecutar completo en Supabase > SQL Editor. Se puede correr más de una vez.
-- =============================================================
alter table public.informes add column if not exists subobras jsonb;
notify pgrst, 'reload schema';
