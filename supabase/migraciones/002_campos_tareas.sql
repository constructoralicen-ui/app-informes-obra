-- Campos extra de las tareas para ClickUp: Ubicación, Unidad, Cantidad, SubObra y fotos de cada tarea.
-- Ejecutar una vez en Supabase > SQL Editor.
alter table public.tareas add column if not exists ubicacion text;
alter table public.tareas add column if not exists unidad text;
alter table public.tareas add column if not exists cantidad numeric;
alter table public.tareas add column if not exists subobra text;
alter table public.tareas add column if not exists fotos int[] not null default '{}';
