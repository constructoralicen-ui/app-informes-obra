import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { puedeBackPresupuestos, puedeEditarInforme, requerirSector, requerirSesion } from "@/lib/auth";
import { esCelular } from "@/lib/dispositivo";
import type { Tarea } from "@/lib/tipos";
import { cargarConsumos, cargarMadre } from "@/lib/presupuestos/datos";
import { buscadorParecidas, opcionParecida } from "@/lib/presupuestos/parecidas";
import { fechaCorta } from "@/lib/titulos";
import { EdicionBase } from "@/components/presupuestos/EditarBase";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { ConfirmarInforme } from "@/components/presupuestos/ConfirmarInforme";

// Confirmar también actualiza las tareas en ClickUp, que puede tardar
export const maxDuration = 300;

/** Paso de confirmación: las tareas del informe con su equivalente sugerido de la lista madre. */
export default async function PresupuestoInformePage({ params, searchParams }: PageProps<"/informes/[id]/presupuesto">) {
  const { id } = await params;
  const tipo = (await searchParams).tipo === "materiales" ? "materiales" : "presupuesto";
  const { supabase } = await requerirSesion();
  const [{ perfil }, { data: informe }, { data: tareas }, rubros, consumos] = await Promise.all([
    requerirSector("presupuestos", "edicion"),
    supabase.from("informes").select("id, titulo, tipo, created_at, obra_id, obras(nombre)").eq("id", id).maybeSingle(),
    supabase.from("tareas").select("*").eq("informe_id", id).eq("incluir", true).order("created_at").returns<Tarea[]>(),
    cargarMadre(supabase),
    cargarConsumos(supabase),
  ]);
  if (!informe) notFound();
  const puede = await puedeEditarInforme(informe);
  // Desde el celular no se arman presupuestos, solo el listado de materiales
  if (!puede || informe.tipo === "semanal" || (tipo === "presupuesto" && (await esCelular()))) redirect(`/informes/${id}`);

  const obra = (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "";

  // Primera sugerencia por palabras, para que la pantalla sirva desde el principio; después la mejora la IA
  const parecidas = buscadorParecidas(rubros.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, rubro: r.nombre }))));
  const nombresRubros = rubros.map((r) => r.nombre);
  const iniciales = (tareas ?? []).map((t) => ({
    tarea: { id: t.id, titulo: t.titulo, rubro: t.rubro, unidad: t.unidad, cantidad: t.cantidad == null ? null : Number(t.cantidad), ubicacion: t.ubicacion ?? "" },
    opciones: parecidas(t.titulo, t.rubro),
    rubro_id: rubros.find((r) => r.nombre === opcionParecida(t.rubro ?? "", nombresRubros))?.id ?? null,
  }));

  return (
    <div className="relative left-1/2 w-[calc(100vw-2rem)] max-w-[80rem] -translate-x-1/2 space-y-5">
      <div>
        <Link href={`/informes/${id}`} className="text-sm text-slate-500 hover:underline">← Volver al informe</Link>
        <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-celeste">{obra}</p>
        <h1 className="text-2xl font-bold">{tipo === "materiales" ? "Listado de materiales del informe" : "Presupuesto del informe"}</h1>
        <p className="text-sm text-slate-500">{informe.titulo ?? "Informe de visita"}</p>
      </div>
      <EdicionBase permitida={puedeBackPresupuestos(perfil)}>
      <SugerirPrecios sector="informe" origen={[informe.titulo ?? "Informe de visita", obra].filter(Boolean).join(" · ")}>
      <ConfirmarInforme
        key={tipo}
        informeId={id}
        tipo={tipo}
        tituloInicial={`${tipo === "materiales" ? "Materiales" : "Presupuesto"} - ${informe.titulo ?? "Informe"} - ${fechaCorta(informe.created_at)}`}
        iniciales={iniciales}
        rubros={rubros}
        consumos={consumos}
      />
      </SugerirPrecios>
      </EdicionBase>
    </div>
  );
}
