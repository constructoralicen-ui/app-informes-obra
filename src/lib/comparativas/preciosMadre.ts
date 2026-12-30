import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { pesos } from "@/lib/presupuestos/formato";
import { claveUnidad } from "@/lib/presupuestos/parecidas";
import { errorMigracion024 } from "@/lib/presupuestos/sugerenciasPrecio";
import { claveTexto } from "@/lib/presupuestos/texto";
import { nombreProveedor, origenComparativa, porcentaje, type TareaComparada } from "./calculo";
import type { ComparativaDB } from "./datos";
import { precioParaComparar } from "./sugerencias";

/** Diferencia con la lista madre, para arriba o para abajo, desde la que se sugiere cambiar el precio. La eligió Licen. */
export const DIFERENCIA_MINIMA = 0.1;

export interface TareaMadre { id: string; nombre: string; unidad: string; precio_material: number; precio_mano_obra: number }

export const leerMadre = (supabase: SupabaseClient) =>
  todasLasFilas<TareaMadre>((a, b) =>
    supabase.from("pres_tareas").select("id, nombre, unidad, precio_material, precio_mano_obra").eq("activa", true).order("id").range(a, b),
  );

/** Siempre el mismo para la misma comparativa, tarea y precio: al volver a finalizarla no se repite, y lo rechazado no vuelve. */
function idSugerencia(comparativa: string, item: string, precio: number) {
  const h = createHash("md5").update(`${comparativa}:${item}:${precio.toFixed(2)}`).digest("hex");
  return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** Precio del ganador en cada tarea que está en la lista madre o en el preciario, al lado del que tiene Licen hoy. Todos sin IVA. */
async function cotejar(supabase: SupabaseClient, c: ComparativaDB, tareas: TareaComparada[], madre: TareaMadre[]) {
  const ganador = c.proveedores.find((p) => p.id === c.ganador_id && !p.licen);
  if (!ganador) return [];
  const idsMaterial = [...new Set(tareas.map((t) => t.material_id).filter((x): x is string => !!x))];
  const { data: materiales, error } = idsMaterial.length
    ? await supabase.from("pres_materiales").select("id, nombre, unidad, precio").in("id", idsMaterial)
    : { data: [], error: null };
  if (error) throw error;
  const porId = new Map(madre.map((t) => [t.id, t]));
  const porNombre = new Map<string, TareaMadre[]>();
  for (const t of madre) porNombre.set(claveTexto(t.nombre), [...(porNombre.get(claveTexto(t.nombre)) ?? []), t]);

  return tareas.flatMap((t) => {
    const precio = Math.round(Number(t.precios[ganador.id] ?? 0) * 100) / 100;
    if (precio <= 0) return [];
    const material = materiales?.find((m) => m.id === t.material_id);
    // Con las dos cosas vinculadas vale la última que se usó para el precio de Licen
    const usarMaterial = material && (!t.tarea_id || t.origen_licen?.startsWith("Preciario"));
    const iguales = porNombre.get(claveTexto(t.nombre)) ?? [];
    const tarea = usarMaterial ? undefined : t.tarea_id ? porId.get(t.tarea_id) : iguales.length === 1 ? iguales[0] : undefined;
    const item = usarMaterial ? material : tarea;
    if (!item || claveUnidad(t.unidad) !== claveUnidad(item.unidad)) return [];
    const deTarea = tarea && precioParaComparar({ ...tarea, precio_material: Number(tarea.precio_material), precio_mano_obra: Number(tarea.precio_mano_obra) });
    const actual = Number((usarMaterial ? material.precio : deTarea?.precio) ?? 0);
    if (actual <= 0) return [];
    const esManoObra = !!tarea && Number(tarea.precio_mano_obra) > 0;
    return [{ id: idSugerencia(c.id, item.id, precio), tarea, item, precio, actual, esManoObra, ganador: nombreProveedor(ganador, c.proveedores.indexOf(ganador)) }];
  });
}

/**
 * Al finalizar: deja en Precios sugeridos los precios del ganador que se alejan de los de Licen. La lista madre no
 * cambia hasta que se aprueben. Devuelve el aviso para mostrar; si algo falla, la comparativa queda finalizada igual.
 */
export async function sugerirPreciosGanador(supabase: SupabaseClient, admin: SupabaseClient, c: ComparativaDB, tareas: TareaComparada[], madre: TareaMadre[], usuario: { id: string; nombre: string }): Promise<string[]> {
  try {
    const distintos = (await cotejar(supabase, c, tareas, madre)).filter((x) => Math.abs(x.precio - x.actual) >= x.actual * DIFERENCIA_MINIMA - 0.001);
    if (!distintos.length) return [];
    const filas = new Map(distintos.map((x) => {
      const cambio = (x.precio / x.actual - 1) * 100;
      return [x.id, {
        id: x.id,
        autor_id: usuario.id,
        autor_nombre: `la app (comparativa finalizada por ${usuario.nombre})`,
        sector: "comparativa",
        origen: `${origenComparativa(c.nombre)}${c.obras ? ` (${c.obras.nombre})` : ""}`,
        tarea_id: x.tarea?.id ?? null,
        material_id: x.tarea ? null : x.item.id,
        nombre: x.item.nombre,
        unidad: x.item.unidad,
        actual_material: x.tarea ? x.tarea.precio_material : x.actual,
        actual_mano_obra: x.tarea ? x.tarea.precio_mano_obra : null,
        precio_material: x.esManoObra ? null : x.precio,
        precio_mano_obra: x.esManoObra ? x.precio : null,
        motivo: `El ganador, ${x.ganador}, cotizó ${pesos(x.precio)} y Licen tiene ${pesos(x.actual)}${x.esManoObra ? " de mano de obra" : " de material"}: ${porcentaje(Math.abs(Math.round(cambio * 10) / 10))} ${cambio > 0 ? "más" : "menos"}.`,
      }];
    }));
    const { data, error } = await admin.from("pres_sugerencias_precio").upsert([...filas.values()], { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) throw error;
    const n = data?.length ?? 0;
    if (!n) return [];
    return [`${n === 1 ? "1 precio del ganador difiere" : `${n} precios del ganador difieren`} ${porcentaje(DIFERENCIA_MINIMA * 100)} o más de los de Licen: ${n === 1 ? "quedó" : "quedaron"} para revisar en Configuración > Precios sugeridos.`];
  } catch (e) {
    console.error("Precios del ganador:", e);
    return [`No se pudieron sugerir los precios del ganador: ${errorMigracion024(e as { code?: string; message: string })}`];
  }
}

/** Al reabrir: saca las sugerencias de esta comparativa que nadie revisó. Se vuelven a armar cuando se finalice. */
export async function quitarSugerenciasGanador(supabase: SupabaseClient, admin: SupabaseClient, c: ComparativaDB, tareas: TareaComparada[]) {
  try {
    const ids = (await cotejar(supabase, c, tareas, await leerMadre(supabase))).map((x) => x.id);
    if (!ids.length) return;
    const { error } = await admin.from("pres_sugerencias_precio").delete().in("id", ids).eq("estado", "pendiente");
    if (error) throw error;
  } catch (e) {
    console.error("Precios del ganador al reabrir:", e);
  }
}
