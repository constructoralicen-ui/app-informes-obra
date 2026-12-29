import { requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { faltaMigracion } from "@/lib/comparativas/datos";
import { COLUMNAS_LISTA, ComparativasPorRubro, type FilaComparativa } from "@/components/comparativas/ListaComparativas";
import { BotonInicio } from "@/components/BotonInicio";
import { BotonNuevo } from "@/components/BotonNuevo";
import { NuevaComparativa } from "@/components/comparativas/NuevaComparativa";

const SIN_OBRA = "Sin obra";

/** Repositorio de comparativas, por obra y rubro. */
export default async function ComparativasPage() {
  const { supabase, user } = await requerirSesion();
  const [{ perfil }, { data, error }, { data: obras }, { data: permisos }, celular] = await Promise.all([
    requerirSector("presupuestos"),
    supabase.from("comp_comparativas").select(COLUMNAS_LISTA).order("fecha", { ascending: false }).order("created_at", { ascending: false }).limit(500).returns<FilaComparativa[]>(),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("obra_miembros").select("obra_id").eq("user_id", user.id).eq("permiso", "editor"),
    esCelular(),
  ]);
  const esAdmin = perfil.rol === "admin";
  const propias = new Set(permisos?.map((m) => m.obra_id as string));
  const arma = !celular && puedeEditar(perfil, "presupuestos");
  // Mismo criterio que comp_puede_editar en la base
  const editable = (c: FilaComparativa) => arma && (esAdmin || c.autor_id === user.id || (!!c.obra_id && propias.has(c.obra_id)));
  const obrasEditables = (obras ?? []).filter((o) => esAdmin || propias.has(o.id));

  const porObra = new Map<string, FilaComparativa[]>();
  for (const c of data ?? []) {
    const nombre = c.obras?.nombre ?? SIN_OBRA;
    porObra.set(nombre, [...(porObra.get(nombre) ?? []), c]);
  }
  const grupos = [...porObra.entries()].sort(([a], [b]) => Number(a === SIN_OBRA) - Number(b === SIN_OBRA));

  return (
    <div className="space-y-6">
      {arma && !error && <BotonNuevo texto="Nueva comparativa"><NuevaComparativa obras={obrasEditables} /></BotonNuevo>}
      {celular && puedeEditar(perfil, "presupuestos") && <p className="card text-sm text-slate-600">Para hacer una comparativa nueva, entrá desde la computadora. En el celular se pueden ver y compartir.</p>}
      <div>
        <BotonInicio />
        <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-celeste">Comparativas</p>
        <h1 className="text-2xl font-bold">Comparativas de proveedores</h1>
      </div>
      {error && <p className="card text-sm text-amber-800">{faltaMigracion(error) ? "Falta ejecutar la migración 026 en Supabase." : error.message}</p>}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Guardadas</h2>
        {!grupos.length && <p className="card text-sm text-slate-500">Todavía no hay comparativas.</p>}
        {grupos.map(([obra, lista]) => (
          <details key={obra} className="group/obra space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/obra:rotate-90">▶</span>
              <span className="min-w-0 flex-1 break-words text-lg font-semibold">{obra}</span>
              <span className="shrink-0 text-xs text-white/70">{lista.length} {lista.length === 1 ? "comparativa" : "comparativas"}</span>
            </summary>
            <div className="ml-2 sm:ml-4"><ComparativasPorRubro lista={lista} editable={editable} /></div>
          </details>
        ))}
      </section>
    </div>
  );
}
