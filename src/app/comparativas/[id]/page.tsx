import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { driveActivo } from "@/lib/drive/conexion";
import { contratistasParaElegir, opcionesVigentes } from "@/lib/desplegables";
import { parsearOpciones } from "@/lib/guia";
import { origenComparativa } from "@/lib/comparativas/calculo";
import { cargarComparativa, cargarMaterialesConPrecio, cargarMemoria } from "@/lib/comparativas/datos";
import { precioParaComparar } from "@/lib/comparativas/sugerencias";
import { cargarMadre } from "@/lib/presupuestos/datos";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";
import { claveTexto } from "@/lib/presupuestos/texto";
import { EditorComparativa } from "@/components/comparativas/EditorComparativa";
import { BotonConfirmar } from "@/components/presupuestos/BotonConfirmar";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { eliminarComparativa } from "../acciones";

// Enviar a ClickUp crea las tareas de a una, y la IA revisa la lista completa
export const maxDuration = 300;

export default async function ComparativaPage({ params }: PageProps<"/comparativas/[id]">) {
  const { id } = await params;
  if (await esCelular()) redirect(`/comparativas/${id}/ver`); // se arman solo en la web, como los presupuestos
  const { supabase, user } = await requerirSesion();
  const consulta = cargarComparativa(supabase, id);
  const ajustesGuardados = ajustesGuia(supabase);
  const desplegables = Promise.all([consulta, ajustesGuardados]).then(([d, lista]) =>
    opcionesVigentes(parsearOpciones(lista?.find((a) => a.clave === "opciones_guia")?.valor), d?.comparativa.obras?.clickup_list_id),
  );
  const [{ perfil }, datos, { data: puede }, rubros, materiales, memoria, ajustes, drive, guia, contratistas, { data: obras }, { data: permisos }] = await Promise.all([
    requerirSector("presupuestos"),
    consulta,
    supabase.rpc("comp_puede_editar", { c: id }),
    cargarMadre(supabase),
    cargarMaterialesConPrecio(supabase),
    cargarMemoria(supabase, id),
    ajustesGuardados,
    driveActivo("comparativa"),
    desplegables,
    consulta.then((d) => contratistasParaElegir(d?.comparativa.obras?.clickup_list_id ?? null)),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("obra_miembros").select("obra_id").eq("user_id", user.id).eq("permiso", "editor"),
  ]);
  if (!datos) notFound();
  if (!puede || !puedeEditar(perfil, "presupuestos")) redirect(`/comparativas/${id}/ver`);
  const { comparativa: c, tareas } = datos;

  const valor = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor as string | undefined;
  let enClickUp: string | undefined;
  try {
    enClickUp = (JSON.parse(valor("mapa_obras") ?? "{}") as Record<string, string>)[c.obras?.nombre ?? ""];
  } catch {}
  const nombresObra = [c.obras?.nombre, enClickUp].filter((x): x is string => !!x).map(claveTexto);
  const deLaObra = guia.subobras.filter((s) => s.obra && nombresObra.includes(claveTexto(s.obra)));
  // Las que se agregaron en ClickUp después de la guía no dicen de qué obra son: se ofrecen en todas
  const subobras = deLaObra.length ? [...deLaObra, ...guia.subobras.filter((s) => !s.obra)] : guia.subobras;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link href={c.obra_id ? `/obras/${c.obra_id}?ver=comparativas` : "/comparativas"} className="text-slate-500 hover:text-slate-800">← {c.obras?.nombre ?? "Comparativas"}</Link>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">Creada por {c.profiles?.nombre ?? c.profiles?.email ?? "—"}</span>
        <div className="ml-auto flex gap-2">
          <Link href={`/comparativas/${id}/ver`} className="btn-secondary px-3 py-1.5 text-xs">👁 Ver</Link>
          {(c.autor_id === user.id || perfil.rol === "admin") && (
            <form action={eliminarComparativa}>
              <input type="hidden" name="id" value={id} />
              <BotonConfirmar mensaje="¿Eliminar esta comparativa? Sus precios dejan de sugerirse en las próximas. No se puede deshacer." className="btn-secondary px-3 py-1.5 text-xs text-red-600">Eliminar</BotonConfirmar>
            </form>
          )}
        </div>
      </div>
      <SugerirPrecios sector="comparativa" origen={origenComparativa(c.nombre)}>
        <EditorComparativa
          comparativa={c}
          tareasIniciales={tareas}
          madre={rubros.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, rubro: r.nombre, ...precioParaComparar(t) })))}
          materiales={materiales}
          memoria={memoria}
          drive={drive}
          contratistas={contratistas}
          obras={(obras ?? []).filter((o) => perfil.rol === "admin" || permisos?.some((m) => m.obra_id === o.id))}
          rubros={guia.rubros.length ? guia.rubros : rubros.map((r) => r.nombre)}
          subobras={[...new Set(subobras.map((s) => s.nombre))]}
        />
      </SugerirPrecios>
    </div>
  );
}
