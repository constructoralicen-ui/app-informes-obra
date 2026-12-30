-- =============================================================
-- 041: PRESUPUESTOS enviados a ClickUp
-- pres_clickup: qué tarea de ClickUp corresponde a cada parte del presupuesto (la principal, cada rubro,
-- cada ubicación y cada tarea), para completar un envío cortado o actualizar sin repetir tareas.
-- Ejecutar completo en Supabase > SQL Editor (después de 016).
-- =============================================================
begin;

create table if not exists public.pres_clickup (
  presupuesto_id uuid not null references public.pres_presupuestos(id) on delete cascade,
  clave text not null,             -- 'raiz', 'r:rubro', 'u:rubro|ubicación' o 'i:id del ítem'
  task_id text not null,
  url text,
  lista_id text not null,          -- lista de ClickUp donde se creó
  datos jsonb not null default '{}'::jsonb, -- lo último que se envió: solo se actualiza lo que cambió
  created_at timestamptz not null default now(),
  primary key (presupuesto_id, clave)
);

alter table public.pres_presupuestos add column if not exists clickup_enviando_at timestamptz;

alter table public.pres_clickup enable row level security;
drop policy if exists "ver envio a clickup" on public.pres_clickup;
create policy "ver envio a clickup" on public.pres_clickup for select to authenticated
  using (public.pres_puede_ver(presupuesto_id));
drop policy if exists "editar envio a clickup" on public.pres_clickup;
create policy "editar envio a clickup" on public.pres_clickup for all to authenticated
  using (public.pres_puede_editar(presupuesto_id)) with check (public.pres_puede_editar(presupuesto_id));

grant select, insert, update, delete on public.pres_clickup to authenticated, service_role;

commit;
