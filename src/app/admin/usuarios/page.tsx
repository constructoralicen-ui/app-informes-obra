import { requerirAdmin } from "@/lib/auth";
import { crearUsuario } from "@/app/acciones";
import { porCliente } from "@/lib/clientes";
import type { Perfil } from "@/lib/tipos";
import { PermisosUsuario } from "@/components/admin/PermisosUsuario";

export default async function AdminUsuariosPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: obras }, { data: usuarios }, { data: miembros }] = await Promise.all([
    supabase.from("obras").select("id, nombre, activa").order("nombre").returns<{ id: string; nombre: string; activa: boolean }[]>(),
    supabase.from("profiles").select("*").order("nombre").returns<Perfil[]>(),
    supabase.from("obra_miembros").select("*"),
  ]);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Usuarios y permisos</h2>
        <p className="text-sm text-slate-500">Entrá a un usuario para elegir qué sectores de la app usa y a qué obras entra.</p>
      </div>
      <form action={crearUsuario} className="card grid gap-3 sm:grid-cols-4">
        <div><label className="label">Nombre</label><input name="nombre" required className="input" /></div>
        <div><label className="label">Email</label><input name="email" type="email" required className="input" /></div>
        <div><label className="label">Contraseña inicial</label><input name="clave" required minLength={6} className="input" /></div>
        <div className="flex items-end"><button className="btn-primary w-full">+ Crear usuario</button></div>
      </form>
      {usuarios?.map((u) => (
        <PermisosUsuario
          key={u.id}
          usuario={u}
          obras={porCliente(obras ?? [])}
          permisos={Object.fromEntries((miembros ?? []).filter((m) => m.user_id === u.id).map((m) => [m.obra_id, m.permiso === "editor" ? "edicion" : "lectura"]))}
        />
      ))}
    </section>
  );
}
