-- 009: consumo de IA (Claude y OpenAI) y espacio usado en Supabase, para las barras de Administración
create table if not exists public.consumo_ia (
  id bigserial primary key,
  proveedor text not null check (proveedor in ('claude', 'openai')),
  modelo text,
  informe_id uuid references public.informes(id) on delete set null,
  tokens_entrada int not null default 0,
  tokens_salida int not null default 0,
  costo_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists consumo_ia_fecha_idx on public.consumo_ia(proveedor, created_at);
alter table public.consumo_ia enable row level security;
drop policy if exists "admin ve consumo" on public.consumo_ia;
create policy "admin ve consumo" on public.consumo_ia for select to authenticated
  using (public.es_admin());
grant select on public.consumo_ia to authenticated;
grant all on public.consumo_ia to service_role;
grant usage, select on sequence public.consumo_ia_id_seq to service_role;

-- Espacio usado: archivos (fotos y audios) y base de datos, en bytes. Solo para administradores.
create or replace function public.uso_supabase() returns json
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not public.es_admin() then
    raise exception 'Solo administradores';
  end if;
  return json_build_object(
    'archivos', coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0),
    'base', pg_database_size(current_database())
  );
end;
$$;
revoke all on function public.uso_supabase() from public, anon;
grant execute on function public.uso_supabase() to authenticated;
