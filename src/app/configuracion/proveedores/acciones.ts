"use server";

import { requerirBackPresupuestos } from "@/lib/auth";
import { nombresDeTareas, normalizar } from "@/lib/clickup";
import { estaEn, listaDirectorio } from "@/lib/comparativas/clickup";
import type { DatosContratistas } from "@/lib/directorio";
import { claveTexto } from "@/lib/presupuestos/texto";
import { CLAVES, leerContratistas } from "@/lib/contratistas";
import { createAdminClient } from "@/lib/supabase/server";
import { actualizarFicha, crearFicha, leerFicha, type Cambio, type Ficha } from "@/lib/fichas";

export type ResultadoFicha = { ok: boolean; mensaje: string; ficha?: Ficha };

const SIN_NOMBRE = { ok: false, mensaje: "El proveedor necesita un nombre." };
const SIN_LISTA = { ok: false, mensaje: "Falta vincular el directorio de proveedores en Configuración > ClickUp." };
const noAceptados = (campos: string[]) => (campos.length ? ` No se pudieron cargar estos datos (revisá el formato): ${campos.join(", ")}.` : "");
const falla = (e: unknown): ResultadoFicha => ({ ok: false, mensaje: `No se pudo guardar en ClickUp: ${e instanceof Error ? e.message : "error"}` });

/** Agrega un proveedor al directorio de ClickUp (id del campo → valor). */
export async function agregarProveedor(nombre: string, valores: Record<string, string>): Promise<ResultadoFicha> {
  const { supabase } = await requerirBackPresupuestos();
  const limpio = nombre.trim();
  if (!normalizar(limpio)) return SIN_NOMBRE;
  const lista = await listaDirectorio(supabase);
  if (!lista) return SIN_LISTA;
  try {
    if (estaEn(limpio, await nombresDeTareas(lista))) return { ok: false, mensaje: `${limpio} ya está en el directorio.` };
    const { id, problemas } = await crearFicha(lista, limpio, valores);
    // Si esperaba en "Contratistas y proveedores", ya está resuelto
    await supabase
      .from("comp_altas_clickup")
      .update({ estado: "agregado", resuelta_at: new Date().toISOString() })
      .eq("tipo", "proveedor").eq("clave", normalizar(limpio)).eq("estado", "pendiente");
    return { ok: true, mensaje: `${limpio} ya está en el directorio y en ClickUp.${noAceptados(problemas)}`, ficha: await leerFicha(id) };
  } catch (e) {
    return falla(e);
  }
}

/** Guarda en ClickUp lo que se cambió de un proveedor. */
export async function guardarProveedor(id: string, nombre: Cambio | null, cambios: Record<string, Cambio>): Promise<ResultadoFicha> {
  const { supabase } = await requerirBackPresupuestos();
  if (nombre && !normalizar(nombre.ahora)) return SIN_NOMBRE;
  const lista = await listaDirectorio(supabase);
  if (!lista) return SIN_LISTA;
  try {
    const { ficha, cambiados, problemas } = await actualizarFicha(lista, id, nombre, cambios);
    if (!cambiados.length && !problemas.length) return { ok: true, mensaje: `${ficha.nombre}: cambios guardados, también en ClickUp.`, ficha };
    const aviso = cambiados.length
      ? ` Alguien cambió en ClickUp mientras editabas: ${cambiados.join(", ")}. Si guardás de nuevo, queda lo tuyo.`
      : "";
    return { ok: false, mensaje: `Falta guardar algo.${aviso}${noAceptados(problemas)}`, ficha };
  } catch (e) {
    return falla(e);
  }
}

/**
 * Guarda en la app qué proveedor del directorio es cada contratista (`proveedorId`) o, si no está en el directorio, su
 * rubro. No cambia nada en ClickUp. Vacío, lo saca.
 */
export async function guardarContratistas(cambios: { nombre: string; proveedorId?: string; rubro?: string }[]): Promise<{ ok: boolean; mensaje: string; guardado?: DatosContratistas }> {
  await requerirBackPresupuestos();
  const texto = (x: unknown) => typeof x === "string" && x.length <= 200;
  if (!Array.isArray(cambios) || cambios.length > 5000 || !cambios.every((c) => texto(c?.nombre) && claveTexto(c.nombre) && texto(c.proveedorId ?? "") && texto(c.rubro ?? "")))
    return { ok: false, mensaje: "Los datos no son válidos." };
  const admin = createAdminClient();
  try {
    const antes = await leerContratistas(admin);
    const vinculos = new Map(Object.entries(antes.vinculos));
    const asignados = new Map(Object.entries(antes.asignados));
    for (const { nombre, proveedorId, rubro } of cambios) {
      const clave = claveTexto(nombre);
      if (proveedorId) vinculos.set(clave, proveedorId);
      else if (proveedorId === "") vinculos.delete(clave);
      if (rubro) asignados.set(clave, [rubro]);
      else if (rubro === "") asignados.delete(clave);
    }
    const guardado = { vinculos: Object.fromEntries(vinculos), asignados: Object.fromEntries(asignados) };
    const { error } = await admin.from("ajustes").upsert([
      { clave: CLAVES.vinculos, valor: JSON.stringify(guardado.vinculos) },
      { clave: CLAVES.asignados, valor: JSON.stringify(guardado.asignados) },
    ]);
    if (error) throw new Error(error.message);
    return { ok: true, mensaje: cambios.length === 1 ? `${cambios[0].nombre}: guardado.` : `${cambios.length} contratistas guardados.`, guardado };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` };
  }
}
