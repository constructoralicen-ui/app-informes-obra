-- =============================================================
-- 039: HONORARIOS, obras que llevan siempre el IVA y la oficina
-- Requiere la 036. Se puede correr más de una vez.
-- =============================================================
alter table public.hon_obras
  add column if not exists iva boolean not null default false,       -- lleva todos los meses, en partes iguales, el IVA de quienes lo facturan
  add column if not exists oficina boolean not null default false;   -- la oficina: recibe honorarios aunque no tenga pagos en ClickUp
alter table public.hon_colaboradores
  add column if not exists pct_oficina numeric(6, 4);                -- parte fija de su honorario que va a la oficina (0,15 = 15 %)
notify pgrst, 'reload schema';
