import { requerirAdmin } from "@/lib/auth";
import { actualizarUsuario, asignarMiembro, crearUsuario, guardarIndicacionesGenerales, guardarObra } from "@/app/acciones";
import type { Obra, Perfil } from "@/lib/tipos";
import { ImportarGuia } from "@/components/ImportarGuia";
import { ActivarSincronizacion } from "@/components/ActivarSincronizacion";
import { BarrasConsumo } from "@/components/BarrasConsumo";

export default async function AdminPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: obras }, { data: usuarios }, { data: miembros }, { data: ajuste }] = await Promise.all([
    supabase.from("obras").select("*").order("nombre").returns<Obra[]>(),
    supabase.from("profiles").select("*").order("nombre").returns<Perfil[]>(),
    supabase.from("obra_miembros").select("*"),
    supabase.from("ajustes").select("valor").eq("clave", "indicaciones_ia").maybeSingle(),
  ]);
  const { data: importada } = await supabase.from("ajustes").select("valor").eq("clave", "guia_importada").maybeSingle();
  const { data: sync } = await supabase.from("ajustes").select("valor").eq("clave", "clickup_webhooks_activado").maybeSingle();
  const permisoDe = (obra: string, user: string) =>
    miembros?.find((m) => m.obra_id === obra && m.user_id === user)?.permiso ?? "ninguno";

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Administración</h1>

      {/* ---------------- Consumo y espacio ---------------- */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Consumo y espacio</h2>
        <BarrasConsumo supabase={supabase} />
      </section>

      {/* ---------------- Indicaciones para la IA ---------------- */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Indicaciones para la IA</h2>
        <form action={guardarIndicacionesGenerales} className="card space-y-3">
          <p className="text-sm text-slate-600">
            Escribí con tus palabras cómo se habla en obra y cómo querés que se carguen las tareas. Se usa en todos los informes.
          </p>
          <textarea
            name="valor"
            defaultValue={ajuste?.valor ?? ""}
            className="input min-h-48 font-mono text-xs"
            placeholder={"Ejemplos:\n- \"Durlock\" o \"placa\" = rubro Construcción en seco\n- \"Metros\" de pared o piso = unidad m2; \"metros\" de zócalo o caño = ml\n- \"El Tano\" es el encargado Juan Pérez\n- Si se habla de pérdidas de agua, prioridad urgente"}
          />
          <button className="btn-primary">Guardar indicaciones</button>
        </form>
        <ImportarGuia ultima={importada?.valor ?? null} />
        <ActivarSincronizacion activado={sync?.valor ?? null} />
      </section>

      {/* ---------------- Obras ---------------- */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Obras</h2>
        <form action={guardarObra} className="card grid gap-3 sm:grid-cols-4">
          <div><label className="label">Nombre</label><input name="nombre" required className="input" /></div>
          <div><label className="label">Dirección</label><input name="direccion" className="input" /></div>
          <div><label className="label">ID lista ClickUp</label><input name="clickup_list_id" className="input" placeholder="901234567" /></div>
          <div className="flex items-end"><button className="btn-primary w-full">+ Crear obra</button></div>
        </form>

        {obras?.map((o) => (
          <details key={o.id} className="card">
            <summary className="cursor-pointer font-semibold">
              {o.nombre} {!o.activa && <span className="text-xs text-slate-400">(archivada)</span>}
              {!o.clickup_list_id && <span className="ml-2 text-xs font-normal text-amber-600">sin lista de ClickUp</span>}
            </summary>
            <form action={guardarObra} className="mt-3 grid gap-3 sm:grid-cols-5">
              <input type="hidden" name="id" value={o.id} />
              <div><label className="label">Nombre</label><input name="nombre" defaultValue={o.nombre} className="input" /></div>
              <div><label className="label">Dirección</label><input name="direccion" defaultValue={o.direccion ?? ""} className="input" /></div>
              <div><label className="label">ID lista ClickUp</label><input name="clickup_list_id" defaultValue={o.clickup_list_id ?? ""} className="input" /></div>
              <div>
                <label className="label">Estado</label>
                <select name="activa" defaultValue={String(o.activa)} className="input">
                  <option value="true">Activa</option>
                  <option value="false">Archivada</option>
                </select>
              </div>
              <div className="flex items-end"><button className="btn-secondary w-full">Guardar</button></div>
              <div className="sm:col-span-5">
                <label className="label">Indicaciones para la IA solo de esta obra (opcional)</label>
                <textarea name="indicaciones_ia" defaultValue={o.indicaciones_ia ?? ""} className="input min-h-20 text-xs"
                  placeholder="Ej.: en esta obra la Torre A es la SubObra 'Edificio Norte'; el proveedor de pintura es Pinturerías Rex" />
              </div>
            </form>

            <h3 className="mt-4 text-sm font-semibold text-slate-600">Equipo de la obra</h3>
            <div className="mt-2 divide-y">
              {usuarios?.filter((u) => u.rol !== "admin").map((u) => (
                <form key={u.id} action={asignarMiembro} className="flex items-center gap-2 py-2 text-sm">
                  <input type="hidden" name="obra_id" value={o.id} />
                  <input type="hidden" name="user_id" value={u.id} />
                  <span className="flex-1">{u.nombre ?? u.email}</span>
                  <select name="permiso" defaultValue={permisoDe(o.id, u.id)} className="input w-40">
                    <option value="ninguno">Sin acceso</option>
                    <option value="editor">Puede cargar informes</option>
                    <option value="lector">Solo ver</option>
                  </select>
                  <button className="btn-secondary px-3 py-2">OK</button>
                </form>
              ))}
              {!usuarios?.some((u) => u.rol !== "admin") && (
                <p className="py-2 text-sm text-slate-500">Creá usuarios abajo para sumarlos a la obra. Los administradores ven todas las obras.</p>
              )}
            </div>
          </details>
        ))}
      </section>

      {/* ---------------- Usuarios ---------------- */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Usuarios</h2>
        <form action={crearUsuario} className="card grid gap-3 sm:grid-cols-4">
          <div><label className="label">Nombre</label><input name="nombre" required className="input" /></div>
          <div><label className="label">Email</label><input name="email" type="email" required className="input" /></div>
          <div><label className="label">Contraseña inicial</label><input name="clave" required minLength={6} className="input" /></div>
          <div className="flex items-end"><button className="btn-primary w-full">+ Crear usuario</button></div>
        </form>

        <div className="card divide-y">
          {usuarios?.map((u) => (
            <form key={u.id} action={actualizarUsuario} className="grid items-end gap-2 py-3 sm:grid-cols-6">
              <input type="hidden" name="id" value={u.id} />
              <div><label className="label">Nombre</label><input name="nombre" defaultValue={u.nombre ?? ""} className="input" /></div>
              <div className="truncate pb-2 text-sm text-slate-500">{u.email}</div>
              <div>
                <label className="label">Rol</label>
                <select name="rol" defaultValue={u.rol} className="input">
                  <option value="usuario">Usuario</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              <div>
                {/* El administrador siempre entra; la columna existe desde la migración 013 */}
                {u.rol !== "admin" && u.pres_admin !== undefined && (
                  <>
                    <label className="label">Back presupuestos</label>
                    <select name="pres_admin" defaultValue={String(u.pres_admin)} className="input">
                      <option value="false">Sin acceso</option>
                      <option value="true">Con acceso</option>
                    </select>
                  </>
                )}
              </div>
              <div><label className="label">ID usuario ClickUp</label><input name="clickup_user_id" defaultValue={u.clickup_user_id ?? ""} className="input" /></div>
              <button className="btn-secondary">Guardar</button>
            </form>
          ))}
        </div>
      </section>
    </div>
  );
}
