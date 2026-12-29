-- =============================================================
-- 038: HONORARIOS, domingos y feriados aparte de los sábados, y viáticos por km
-- Requiere la 036. Se puede correr más de una vez.
-- =============================================================
begin;

alter table public.hon_config
  add column if not exists valor_domingo numeric not null default 0,  -- domingo o feriado trabajado (valor_dia queda para los sábados)
  add column if not exists valor_km numeric not null default 0;       -- lo que se paga por km de viático

alter table public.hon_novedades add column if not exists km numeric(10, 2);  -- solo viáticos: los km con los que se calculó
alter table public.hon_novedades drop constraint if exists hon_novedades_tipo_check;
alter table public.hon_novedades add constraint hon_novedades_tipo_check check (tipo in ('adelanto', 'viatico', 'dia', 'domingo', 'extra'));

commit;
notify pgrst, 'reload schema';
