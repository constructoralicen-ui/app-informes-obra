import Link from "next/link";
import { requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar, puedeVer } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { BotonInicio } from "@/components/BotonInicio";
import { BotonNuevo } from "@/components/BotonNuevo";
import { crearPresupuesto } from "./acciones";
import { nombrePresupuesto, obraDe } from "@/lib/presupuestos/calculo";
import { pesos } from "@/lib/presupuestos/formato";

interface Fila {
  id: string;
  autor_id: string | null;
  titulo: string | null;
  obra_id: string | null;
  obra_nombre: string | null;
  iva: number;
  updated_at: string;
  tipo?: "presupuesto" | "materiales";
  obras: { nombre: string } | null;
  profiles: { nombre: string | null; email: string } | null;
  pres_items: { cantidad: number | null; precio_material: number; precio_mano_obra: number }[];
}

const SIN_OBRA = "Sin obra";
const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default async function PresupuestosPage() {
  const { supabase, user } = await requerirSesion();
  const [{ perfil }, { data: presupuestos }, { data: obras }, { data: permisos }, celular] = await Promise.all([
    requerirSector("presupuestos"),
    supabase
      .from("pres_presupuestos")
      .select("*, obras(nombre), profiles(nombre, email), pres_items(cantidad, precio_material, precio_mano_obra)")
      .order("updated_at", { ascending: false })
      .limit(500)
      .returns<Fila[]>(),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("obra_miembros").select("obra_id").eq("user_id", user.id).eq("permiso", "editor"),
    esCelular(),
  ]);
  const total = (p: Fila) =>
    p.pres_items.reduce((a, i) => a + Number(i.cantidad ?? 0) * (Number(i.precio_material) + Number(i.precio_mano_obra)), 0) * (1 + Number(p.iva));
  // Mismo criterio que pres_puede_editar en la base
  const obrasEditables = new Set(permisos?.map((m) => m.obra_id as string));
  const arma = !celular && puedeEditar(perfil, "presupuestos");
  const editable = (p: Fila) =>
    arma && (perfil.rol === "admin" || p.autor_id === user.id || (!!p.obra_id && obrasEditables.has(p.obra_id)));

  // Obra -> presupuestos. Primero la obra con cambios más recientes; los que no tienen obra, al final.
  const porObra = new Map<string, Fila[]>();
  for (const p of presupuestos ?? []) {
    const nombre = obraDe(p) ?? SIN_OBRA;
    porObra.set(nombre, [...(porObra.get(nombre) ?? []), p]);
  }
  const grupos = [...porObra.entries()].sort(([a], [b]) => Number(a === SIN_OBRA) - Number(b === SIN_OBRA));

  return (
    <div className="space-y-6">
      {arma && (
        <BotonNuevo texto="Nuevo presupuesto">
        <form action={crearPresupuesto} className="card grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <h2 className="text-lg font-semibold sm:col-span-3">Nuevo presupuesto</h2>
          <div>
            <label className="label" htmlFor="obra">Obra</label>
            <select id="obra" name="obra" className="input">
              <option value="">Sin obra (se puede elegir después)</option>
              {obras?.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="titulo">Título (opcional)</label>
            <input id="titulo" name="titulo" className="input" placeholder="Ej. Remodelación baño PB" />
          </div>
          <button className="btn-primary">+ Armar presupuesto</button>
        </form>
        </BotonNuevo>
      )}
      {celular && puedeEditar(perfil, "presupuestos") && <p className="card text-sm text-slate-600">Para hacer un presupuesto nuevo, entrá desde la computadora. En el celular se pueden ver y compartir.</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <BotonInicio />
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-celeste">Presupuestos</p>
          <h1 className="text-2xl font-bold">Presupuestos de obra</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {arma && <Link href="/presupuestos/importar" className="btn-secondary">⬆ Importar Excel o PDF</Link>}
          {puedeVer(perfil, "precios") && <Link href="/presupuestos/precios" className="btn-secondary">🔎 Consultar precios</Link>}
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Guardados</h2>
        {!grupos.length && <p className="card text-sm text-slate-500">Todavía no hay presupuestos.</p>}
        {grupos.map(([obra, lista]) => (
          <details key={obra} className="group/obra space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/obra:rotate-90">▶</span>
              <span className="min-w-0 flex-1 break-words text-lg font-semibold">{obra}</span>
              <span className="shrink-0 text-xs text-white/70">{lista.length} {lista.length === 1 ? "presupuesto" : "presupuestos"}</span>
            </summary>
            {lista.map((p) => (
              <div key={p.id} className="card ml-2 flex flex-wrap items-center gap-x-4 gap-y-3 py-3 sm:ml-4">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="break-words font-semibold">
                      {nombrePresupuesto(p)}
                      {p.tipo === "materiales" && <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">Solo materiales</span>}
                    </p>
                  <p className="text-sm text-slate-500">
                    {p.pres_items.length} {p.pres_items.length === 1 ? "tarea" : "tareas"} · {p.profiles?.nombre ?? p.profiles?.email ?? "—"} · {fecha(p.updated_at)}
                  </p>
                </div>
                {p.tipo !== "materiales" && <span className="font-semibold text-slate-800">{pesos(total(p))} <span className="text-xs font-normal text-slate-500">con IVA</span></span>}
                <div className="flex w-full gap-2 sm:w-auto">
                  <Link href={`/presupuestos/${p.id}/ver`} className="btn-secondary flex-1 whitespace-nowrap px-3 py-2">👁 Ver</Link>
                  {editable(p) && <Link href={`/presupuestos/${p.id}`} className="btn-primary flex-1 whitespace-nowrap px-3 py-2">✏️ Editar</Link>}
                </div>
              </div>
            ))}
          </details>
        ))}
      </section>
    </div>
  );
}
