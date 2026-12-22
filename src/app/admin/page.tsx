import { requerirAdmin } from "@/lib/auth";
import { crearUsuario, guardarIndicacionesGenerales } from "@/app/acciones";
import { CLIENTES, clienteDe } from "@/lib/clientes";
import type { Obra, Perfil } from "@/lib/tipos";
import { ImportarGuia } from "@/components/ImportarGuia";
import { ActivarSincronizacion } from "@/components/ActivarSincronizacion";
import { FormObra } from "@/components/admin/FormObra";
import { PermisosUsuario } from "@/components/admin/PermisosUsuario";
import { BarrasConsumo } from "@/components/BarrasConsumo";

export default async function AdminPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: obras }, { data: usuarios }, { data: miembros }, { data: ajuste }, { data: importada }, { data: sync }] = await Promise.all([
    supabase.from("obras").select("*").order("nombre").returns<Obra[]>(),
    supabase.from("profiles").select("*").order("nombre").returns<Perfil[]>(),
    supabase.from("obra_miembros").select("*"),
    supabase.from("ajustes").select("valor").eq("clave", "indicaciones_ia").maybeSingle(),
    supabase.from("ajustes").select("valor").eq("clave", "guia_importada").maybeSingle(),
    supabase.from("ajustes").select("valor").eq("clave", "clickup_webhooks_activado").maybeSingle(),
  ]);
  const porCliente = CLIENTES.map((cliente) => ({
    cliente,
    lista: (obras ?? []).filter((o) => clienteDe(o.nombre) === cliente),
  })).filter((g) => g.lista.length);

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
        <FormObra />
        {porCliente.map(({ cliente, lista }) => (
          <details key={cliente} className="group/cli space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/cli:rotate-90">▶</span>
              <span className="flex-1 text-lg font-semibold">{cliente}</span>
              <span className="text-xs text-white/70">
                {lista.length} {lista.length === 1 ? "obra" : "obras"} · {lista.filter((o) => o.clickup_list_id).length} en ClickUp
              </span>
            </summary>
            {lista.map((o) => (
              <details key={o.id} className="card ml-2 py-3 sm:ml-4">
                <summary className="cursor-pointer font-semibold">
                  {o.nombre} {!o.activa && <span className="text-xs text-slate-400">(archivada)</span>}
                  {o.clickup_list_id ? (
                    <span className="ml-2 text-xs font-normal text-emerald-700">✓ vinculada con ClickUp</span>
                  ) : (
                    <span className="ml-2 text-xs font-normal text-amber-600">sin lista de ClickUp</span>
                  )}
                </summary>
                <FormObra obra={o} />
              </details>
            ))}
          </details>
        ))}
      </section>

      {/* ---------------- Usuarios ---------------- */}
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
            obras={porCliente.map(({ cliente, lista }) => ({ cliente, lista: lista.map(({ id, nombre, activa }) => ({ id, nombre, activa })) }))}
            permisos={Object.fromEntries((miembros ?? []).filter((m) => m.user_id === u.id).map((m) => [m.obra_id, m.permiso === "editor" ? "edicion" : "lectura"]))}
          />
        ))}
      </section>
    </div>
  );
}
