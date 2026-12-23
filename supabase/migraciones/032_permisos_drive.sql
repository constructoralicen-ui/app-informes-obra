-- =============================================================
-- 032: PERMISOS PARA GUARDAR PRESUPUESTOS EN DRIVE
-- El servidor arma los archivos que van a Drive y necesita leer las tablas de presupuestos. En esta base las tablas nuevas
-- no le dan ese permiso solas, y las migraciones 010 a 023 no lo pedían ("permission denied for table pres_presupuestos").
-- Solo lectura, y solo para el servidor: no cambia lo que ve cada usuario.
-- Ejecutar completo en Supabase > SQL Editor. Se puede correr más de una vez.
-- =============================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'pres\_%' loop
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
