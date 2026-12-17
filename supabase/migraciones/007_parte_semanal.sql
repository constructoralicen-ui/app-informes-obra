-- 007: tipo de informe. "visita" = Informe de visita (tareas nuevas, van a ClickUp);
-- "semanal" = Parte semanal (trabajos ya realizados, solo PDF).
alter table public.informes add column if not exists tipo text not null default 'visita';
alter table public.informes drop constraint if exists informes_tipo_check;
alter table public.informes add constraint informes_tipo_check check (tipo in ('visita', 'semanal'));
create index if not exists informes_obra_tipo_idx on public.informes(obra_id, tipo, created_at desc);
