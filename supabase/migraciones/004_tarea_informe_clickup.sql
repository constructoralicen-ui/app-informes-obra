-- Tarea "madre" del informe en ClickUp (las tareas van como subtareas).
-- Ejecutar una vez en Supabase > SQL Editor.
alter table public.informes add column if not exists clickup_task_id text;
alter table public.informes add column if not exists clickup_url text;
