-- =============================================================
-- 021: PRESUPUESTOS — el preciario usa los rubros y códigos del Excel de Licen
-- Los materiales se agrupan con los mismos rubros que la planilla madre y conservan el código del
-- Excel (06-013). Reemplaza a los 16 rubros de compra de la 014. Suma presentación y fecha del precio.
-- Después de ejecutarla hay que subir el Excel: hasta entonces los materiales quedan sin rubro ni código.
-- Ejecutar completo en Supabase > SQL Editor (después de 014). Se puede correr más de una vez.
-- =============================================================
begin;

alter table public.pres_materiales add column if not exists presentacion text;
alter table public.pres_materiales add column if not exists fecha_precio text; -- como figura en el Excel: "dic-2026"

-- ---------- Código ----------
-- Prefijo del rubro + número. Si viene uno válido para el rubro (el del Excel) se respeta;
-- si no, se conserva el que tenía o se genera el siguiente.
create or replace function public.pres_codigo_material() returns trigger
language plpgsql set search_path = public as $$
declare
  pre text;
begin
  if new.rubro_id is null then return new; end if;
  select prefijo into pre from pres_rubros_materiales where id = new.rubro_id;
  if new.codigo ~ ('^' || pre || '-\d{1,6}$') then return new; end if;
  if tg_op = 'UPDATE' and old.codigo ~ ('^' || pre || '-\d{1,6}$') then
    new.codigo := old.codigo;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('pres_codigo_material'));
  select pre || '-' || lpad((coalesce(max(substring(codigo from length(pre) + 2)::int), 0) + 1)::text, 3, '0')
    into new.codigo
    from pres_materiales
    where codigo ~ ('^' || pre || '-\d{1,6}$') and id <> new.id;
  return new;
end;
$$;
drop trigger if exists pres_materiales_codigo on public.pres_materiales;
create trigger pres_materiales_codigo before insert or update of rubro_id, codigo on public.pres_materiales
  for each row execute function public.pres_codigo_material();

-- Darle otro código a un material cuando el suyo pasó a otro en el Excel
create or replace function public.pres_recodificar_material(p_id uuid) returns void
language plpgsql set search_path = public as $$
declare
  r uuid;
begin
  if not public.pres_es_admin() then raise exception 'No tenés permiso para editar los precios'; end if;
  select rubro_id into r from pres_materiales where id = p_id;
  update pres_materiales set rubro_id = null, codigo = null where id = p_id;
  update pres_materiales set rubro_id = r where id = p_id;
end;
$$;
revoke all on function public.pres_recodificar_material(uuid) from public, anon;
grant execute on function public.pres_recodificar_material(uuid) to authenticated;

-- ---------- Rubros ----------
alter table public.pres_rubros_materiales drop constraint if exists pres_rubros_materiales_prefijo_check;
alter table public.pres_rubros_materiales add constraint pres_rubros_materiales_prefijo_check check (prefijo ~ '^[A-Z0-9]{2,3}$');

insert into public.pres_rubros_materiales (prefijo, nombre, orden) values
  ('01', 'Tareas preliminares', 1),
  ('03', 'Movimiento de suelo', 3),
  ('04', 'Hormigón', 4),
  ('06', 'Albañilería', 6),
  ('07', 'Impermeabilización', 7),
  ('08', 'Instalación sanitaria', 8),
  ('10', 'Instalación contra incendio', 10),
  ('11', 'Instalación de gas', 11),
  ('12', 'Calefacción', 12),
  ('13', 'Instalación eléctrica', 13),
  ('16', 'Durlock', 16),
  ('17', 'Pintura', 17),
  ('18', 'Herrería', 18),
  ('21', 'Carpintero de madera', 21),
  ('22', 'Techista y zinguero', 22),
  ('24', 'Pisos y revestimientos', 24),
  ('25', 'Vidrios y espejos', 25),
  ('27', 'Aceros inoxidables', 27),
  ('31', 'Jardín', 31),
  ('33', 'Pileta', 33),
  ('34', 'Parrillas', 34),
  ('37', 'Alambrados', 37)
on conflict (prefijo) do nothing;

-- Los 16 rubros de compra de la 014 (no toca los que se hayan creado a mano)
with viejos as (
  select id from public.pres_rubros_materiales
  where prefijo in ('COR','HOR','PER','MAD','FER','SAN','ELE','CAL','SEC','PIN','PIS','IMP','TEC','ABE','INC','VAR')
)
update public.pres_materiales set rubro_id = null, codigo = null where rubro_id in (select id from viejos);
delete from public.pres_rubros_materiales
  where prefijo in ('COR','HOR','PER','MAD','FER','SAN','ELE','CAL','SEC','PIN','PIS','IMP','TEC','ABE','INC','VAR');

commit;
