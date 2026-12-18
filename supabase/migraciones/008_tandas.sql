-- 008: tandas de la carga rápida (varias fotos con sus audios que se mandan juntas)
-- En ClickUp: "Informe de visita (Encargado) - fecha" > "Foto N (Encargado) - Prioridad" > tareas
create table if not exists public.tandas (
  id uuid primary key,
  obra_id uuid not null references public.obras(id) on delete cascade,
  titulo text,
  clickup_task_id text,
  clickup_url text,
  created_at timestamptz not null default now()
);
alter table public.tandas enable row level security;
drop policy if exists "ver tandas" on public.tandas;
create policy "ver tandas" on public.tandas for select to authenticated
  using (public.es_miembro(obra_id));
drop policy if exists "crear tandas" on public.tandas;
create policy "crear tandas" on public.tandas for insert to authenticated
  with check (public.puede_editar(obra_id));
grant select, insert on public.tandas to authenticated;
grant all on public.tandas to service_role;

alter table public.informes add column if not exists tanda_id uuid references public.tandas(id) on delete set null;
alter table public.informes add column if not exists tanda_orden int;
create index if not exists informes_tanda_idx on public.informes(tanda_id);
