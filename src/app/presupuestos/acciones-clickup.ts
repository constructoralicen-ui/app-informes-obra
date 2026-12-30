"use server";

import { headers } from "next/headers";
import { subobrasDeObra } from "@/app/acciones";
import { requerirSector } from "@/lib/auth";
import { armarArbol, enviarTanda, leerEnviadas, nombreGeneral, principalDe, type ResultadoTanda } from "@/lib/presupuestos/clickup";
import { cargarPresupuesto } from "@/lib/presupuestos/datos";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";

/** Presupuesto que el usuario puede editar, con la lista de ClickUp de su obra. */
async function editable(id: string) {
  const { supabase } = await requerirSector("presupuestos", "edicion");
  const [{ data: puede }, datos] = await Promise.all([supabase.rpc("pres_puede_editar", { p: id }), cargarPresupuesto(supabase, id)]);
  if (!puede || !datos) return { error: "No tenés permiso para editar este presupuesto." } as const;
  const { presupuesto, items } = datos;
  if (!items.length) return { error: "El presupuesto todavía no tiene tareas." } as const;
  if (!presupuesto.obra_id) return { error: "Elegí la obra del presupuesto (arriba, al lado del título): las tareas van a su lista de ClickUp." } as const;
  const { data: obra } = await supabase.from("obras").select("nombre, clickup_list_id").eq("id", presupuesto.obra_id).maybeSingle();
  if (!obra?.clickup_list_id) return { error: "Esta obra no tiene lista de ClickUp configurada. Se carga en Configuración > Obras con ClickUp." } as const;
  return { supabase, presupuesto, items, obra: obra as { nombre: string; clickup_list_id: string } };
}

export interface DatosEnvio {
  nombre: string;
  obra: string;
  rubros: number;
  ubicaciones: number;
  tareas: number;
  sinUbicacion: number;
  sinCantidad: number;
  subobras: string[];
  /** Si ya se envió: el enlace a la tarea general y con qué SubObra. */
  enviado: { url: string | null; subobra: string | null } | null;
}

/** Lo que se muestra antes de enviar. */
export async function prepararEnvio(id: string): Promise<DatosEnvio | { error: string }> {
  try {
    const c = await editable(id);
    if ("error" in c) return { error: c.error! };
    const [enviadas, subobras] = await Promise.all([leerEnviadas(c.supabase, id), subobrasDeObra(c.presupuesto.obra_id!).catch(() => [])]);
    const claves = armarArbol(c.presupuesto, c.items, { obra: "", subobra: null, rubroDe: () => null }).map((n) => n.clave);
    const cuantas = (prefijo: string) => claves.filter((k) => k.startsWith(prefijo)).length;
    const principal = principalDe(enviadas);
    return {
      nombre: nombreGeneral(c.presupuesto),
      obra: c.obra.nombre,
      rubros: cuantas("r:"),
      ubicaciones: cuantas("u:"),
      tareas: c.items.length,
      sinUbicacion: c.items.filter((i) => !i.ubicacion.trim()).length,
      sinCantidad: c.items.filter((i) => !i.cantidad).length,
      subobras,
      enviado: principal && { url: principal.url, subobra: principal.datos.subobra ?? null },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo leer el presupuesto." };
  }
}

/** Manda una tanda de tareas a ClickUp. La pantalla la llama hasta que esté todo. */
export async function enviarPresupuestoAClickUp(id: string, d: { subobra: string | null; deNuevo: boolean }): Promise<ResultadoTanda> {
  const c = await editable(id);
  if ("error" in c) return { estado: "error", mensaje: c.error!, hechas: 0, total: 0, creadas: 0, actualizadas: 0, avisos: [] };
  const mapa = (await ajustesGuia(c.supabase))?.find((a) => a.clave === "mapa_obras")?.valor;
  let obra = c.obra.nombre;
  try {
    obra = (JSON.parse(mapa ?? "{}") as Record<string, string>)[obra] ?? obra;
  } catch {}
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  return enviarTanda(c.supabase, c.presupuesto, c.items, {
    lista: c.obra.clickup_list_id,
    obra,
    subobra: d.subobra,
    deNuevo: d.deNuevo,
    enlace: `${origen}/presupuestos/${id}/ver`,
  });
}
